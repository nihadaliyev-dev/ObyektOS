import "server-only";
import { Prisma, type ProjectStatus, type StageStatus } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { ProjectInput } from "@/lib/validation/domain";
import { writeAudit } from "./audit";
import { getScope, getScopeWith } from "./context";
import { ConflictError, InvalidStateError, NotFoundError } from "./errors";
import { projectScope, viaProjectScope } from "./scope";

export const DEFAULT_STAGES = [
  "Söküntü",
  "Hörgü/Suvaq",
  "Elektrik",
  "Santexnika",
  "Alçıpan/Malyar",
  "Döşəmə/Kafel",
  "Təhvil",
] as const;

const projectListSelect = {
  id: true,
  name: true,
  code: true,
  address: true,
  clientName: true,
  areaSqm: true,
  packageType: true,
  status: true,
  startDate: true,
  targetEndDate: true,
  updatedAt: true,
  assignedForeman: { select: { id: true, fullName: true } },
  stages: { select: { progressPct: true } },
} satisfies Prisma.ProjectSelect;

export async function listProjects(params: { status?: ProjectStatus | ProjectStatus[]; search?: string } = {}) {
  const ctx = await getScope();
  const status = Array.isArray(params.status) ? { in: params.status } : params.status;
  const search = params.search?.trim();
  return prisma.project.findMany({
    where: {
      ...projectScope(ctx),
      status,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { code: { contains: search, mode: "insensitive" } },
              { clientName: { contains: search, mode: "insensitive" } },
              { address: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    select: projectListSelect,
  });
}

/** Full project for the command center. Throws NotFoundError if outside the caller's scope. */
export async function getProject(projectId: string) {
  const ctx = await getScope();
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...projectScope(ctx) },
    // The portal token is a bearer secret: only getPortalSettings (project:manage) may return it.
    omit: { clientPortalToken: true },
    include: {
      assignedForeman: { select: { id: true, fullName: true, phone: true } },
      stages: { orderBy: { orderIndex: "asc" } },
    },
  });
  if (!project) throw new NotFoundError("Project");
  return project;
}

/**
 * Ensures the caller can access the project and returns minimal fields.
 * Use before any write that targets a child entity of a project.
 */
export async function assertProjectAccess(projectId: string) {
  const ctx = await getScope();
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...projectScope(ctx) },
    select: { id: true, organizationId: true, name: true, status: true, assignedForemanId: true },
  });
  if (!project) throw new NotFoundError("Project");
  return { ctx, project };
}

async function assertForemanInOrg(tx: Prisma.TransactionClient, organizationId: string, userId: string | null) {
  if (!userId) return;
  const user = await tx.user.findFirst({
    where: { id: userId, organizationId, isActive: true, role: { in: ["FOREMAN", "OWNER"] } },
    select: { id: true },
  });
  if (!user) throw new InvalidStateError("Invalid foreman", "Seçilmiş prorab bu şirkətə aid deyil.");
}

function mapUniqueCodeError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new ConflictError("Project code taken", "Bu obyekt kodu artıq istifadə olunur.");
  }
  throw error;
}

export async function suggestProjectCode(): Promise<string> {
  const ctx = await getScope();
  const year = new Date().getFullYear();
  const prefix = `OBY-${year}-`;
  const existing = await prisma.project.findMany({
    where: { organizationId: ctx.organizationId, code: { startsWith: prefix } },
    select: { code: true },
  });
  const max = existing.reduce((acc, p) => {
    const n = Number.parseInt(p.code.slice(prefix.length), 10);
    return Number.isFinite(n) && n > acc ? n : acc;
  }, 0);
  return `${prefix}${String(max + 1).padStart(2, "0")}`;
}

export async function createProject(input: ProjectInput) {
  const ctx = await getScopeWith("project:manage");
  try {
    return await prisma.$transaction(async (tx) => {
      await assertForemanInOrg(tx, ctx.organizationId, input.assignedForemanId);
      const project = await tx.project.create({
        data: {
          ...input,
          organizationId: ctx.organizationId,
          clientPortalToken: newPortalToken(),
          stages: { create: DEFAULT_STAGES.map((name, orderIndex) => ({ name, orderIndex })) },
        },
        select: { id: true },
      });
      await writeAudit(tx, ctx, "PROJECT_CREATED", "Project", project.id, { code: input.code });
      return project;
    });
  } catch (error) {
    mapUniqueCodeError(error);
  }
}

export async function updateProject(projectId: string, input: ProjectInput) {
  const ctx = await getScopeWith("project:manage");
  try {
    return await prisma.$transaction(async (tx) => {
      await assertForemanInOrg(tx, ctx.organizationId, input.assignedForemanId);
      const { count } = await tx.project.updateMany({ where: { id: projectId, organizationId: ctx.organizationId }, data: input });
      if (count === 0) throw new NotFoundError("Project");
      await writeAudit(tx, ctx, "PROJECT_UPDATED", "Project", projectId);
      return { id: projectId };
    });
  } catch (error) {
    mapUniqueCodeError(error);
  }
}

export async function setProjectStatus(projectId: string, status: ProjectStatus) {
  const ctx = await getScopeWith("project:manage");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.project.updateMany({ where: { id: projectId, organizationId: ctx.organizationId }, data: { status } });
    if (count === 0) throw new NotFoundError("Project");
    await writeAudit(tx, ctx, "PROJECT_UPDATED", "Project", projectId, { status });
  });
}

export async function deleteProject(projectId: string) {
  const ctx = await getScopeWith("project:manage");
  await prisma.$transaction(async (tx) => {
    const project = await tx.project.findFirst({ where: { id: projectId, organizationId: ctx.organizationId }, select: { id: true, code: true } });
    if (!project) throw new NotFoundError("Project");
    // Expense / DailySiteLog cascade from Project, so a single delete removes the whole tree.
    await tx.project.delete({ where: { id: project.id } });
    await writeAudit(tx, ctx, "PROJECT_DELETED", "Project", project.id, { code: project.code });
  });
}

/* ---------- Stages ---------- */

function stageStatusFor(progressPct: number): StageStatus {
  if (progressPct >= 100) return "COMPLETED";
  if (progressPct > 0) return "IN_PROGRESS";
  return "NOT_STARTED";
}

export async function updateStageProgress(stageId: string, progressPct: number) {
  const ctx = await getScopeWith("stage:update");
  if (!Number.isInteger(progressPct) || progressPct < 0 || progressPct > 100) {
    throw new InvalidStateError("Invalid progress", "Faiz 0–100 arası olmalıdır.");
  }
  return prisma.$transaction(async (tx) => {
    const stage = await tx.projectStage.findFirst({ where: { id: stageId, ...viaProjectScope(ctx) }, select: { id: true, projectId: true, progressPct: true } });
    if (!stage) throw new NotFoundError("Stage");
    await tx.projectStage.update({ where: { id: stage.id }, data: { progressPct, status: stageStatusFor(progressPct) } });
    await writeAudit(tx, ctx, "STAGE_UPDATED", "ProjectStage", stage.id, { projectId: stage.projectId, from: stage.progressPct, to: progressPct });
    return { projectId: stage.projectId };
  });
}

/* ---------- Client portal ---------- */

function newPortalToken(): string {
  return randomBytes(24).toString("base64url");
}

export async function regeneratePortalToken(projectId: string): Promise<string> {
  const ctx = await getScopeWith("project:manage");
  const token = newPortalToken();
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.project.updateMany({ where: { id: projectId, organizationId: ctx.organizationId }, data: { clientPortalToken: token } });
    if (count === 0) throw new NotFoundError("Project");
    await writeAudit(tx, ctx, "PORTAL_TOKEN_REGENERATED", "Project", projectId);
  });
  return token;
}

export async function setPortalEnabled(projectId: string, enabled: boolean) {
  const ctx = await getScopeWith("project:manage");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.project.updateMany({ where: { id: projectId, organizationId: ctx.organizationId }, data: { clientPortalEnabled: enabled } });
    if (count === 0) throw new NotFoundError("Project");
    await writeAudit(tx, ctx, "PORTAL_TOGGLED", "Project", projectId, { enabled });
  });
}

/** Portal link details for the project's owner-facing portal manager (never used by the public portal). */
export async function getPortalSettings(projectId: string) {
  const ctx = await getScopeWith("project:manage");
  const project = await prisma.project.findFirst({
    where: { id: projectId, organizationId: ctx.organizationId },
    select: { id: true, clientPortalToken: true, clientPortalEnabled: true, clientName: true, clientPhone: true, name: true },
  });
  if (!project) throw new NotFoundError("Project");
  return project;
}

/* ---------- Telegram: active project selection ---------- */

/** Projects a user may pick in the bot: assigned ones for FOREMAN, all active ones otherwise. */
export async function listSelectableProjects() {
  const ctx = await getScope();
  return prisma.project.findMany({
    where: { ...projectScope(ctx), status: "ACTIVE" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });
}

export async function setActiveProject(projectId: string) {
  const { ctx, project } = await assertProjectAccess(projectId);
  if (project.status !== "ACTIVE") throw new InvalidStateError("Project not active", "Bu obyekt aktiv deyil.");
  await prisma.user.update({ where: { id: ctx.userId }, data: { activeProjectId: project.id } });
  return project;
}
