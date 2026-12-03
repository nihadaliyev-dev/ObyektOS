import "server-only";
import { can } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import type { SiteLogInput } from "@/lib/validation/domain";
import { writeAudit } from "./audit";
import { getScope, getScopeWith } from "./context";
import { ForbiddenError, InvalidStateError, NotFoundError } from "./errors";
import { projectScope, viaProjectScope } from "./scope";

export async function listSiteLogs(projectId: string) {
  const ctx = await getScope();
  return prisma.dailySiteLog.findMany({
    where: { projectId, ...viaProjectScope(ctx) },
    orderBy: { logDate: "desc" },
    include: { author: { select: { fullName: true } }, stage: { select: { id: true, name: true } } },
  });
}

/** Logs from foremen waiting for the owner to publish them to the client portal. */
export async function countUnpublishedSiteLogs() {
  const ctx = await getScope();
  return prisma.dailySiteLog.count({ where: { ...viaProjectScope(ctx), visibleToClient: false } });
}

export async function createSiteLog(input: SiteLogInput) {
  const ctx = await getScopeWith("sitelog:create");
  return prisma.$transaction(async (tx) => {
    const project = await tx.project.findFirst({ where: { id: input.projectId, ...projectScope(ctx) }, select: { id: true } });
    if (!project) throw new NotFoundError("Project");
    if (input.stageId) {
      const stage = await tx.projectStage.findFirst({ where: { id: input.stageId, projectId: project.id }, select: { id: true } });
      if (!stage) throw new InvalidStateError("Stage not in project", "Seçilmiş mərhələ bu obyektə aid deyil.");
    }
    return tx.dailySiteLog.create({
      data: {
        projectId: project.id,
        stageId: input.stageId,
        authorId: ctx.userId,
        summary: input.summary,
        photoUrls: input.photoUrls,
        visibleToClient: false,
        logDate: input.logDate ?? new Date(),
      },
      select: { id: true, projectId: true },
    });
  });
}

export async function setSiteLogVisibility(logId: string, visibleToClient: boolean) {
  const ctx = await getScopeWith("sitelog:publish");
  return prisma.$transaction(async (tx) => {
    const log = await tx.dailySiteLog.findFirst({ where: { id: logId, ...viaProjectScope(ctx) }, select: { id: true, projectId: true } });
    if (!log) throw new NotFoundError("DailySiteLog");
    await tx.dailySiteLog.update({ where: { id: log.id }, data: { visibleToClient } });
    await writeAudit(tx, ctx, "SITE_LOG_PUBLISHED", "DailySiteLog", log.id, { projectId: log.projectId, visibleToClient });
    return { projectId: log.projectId };
  });
}

/** Authors may delete their own unpublished logs; publishers may delete any log in scope. */
export async function deleteSiteLog(logId: string) {
  const ctx = await getScope();
  const log = await prisma.dailySiteLog.findFirst({
    where: { id: logId, ...viaProjectScope(ctx) },
    select: { id: true, projectId: true, authorId: true, visibleToClient: true, photoUrls: true },
  });
  if (!log) throw new NotFoundError("DailySiteLog");
  const isPublisher = can(ctx.role, "sitelog:publish");
  if (!isPublisher && (log.authorId !== ctx.userId || log.visibleToClient)) throw new ForbiddenError("sitelog:delete");
  await prisma.dailySiteLog.delete({ where: { id: log.id } });
  const photoUrls = Array.isArray(log.photoUrls) ? log.photoUrls.filter((u): u is string => typeof u === "string") : [];
  return { projectId: log.projectId, photoUrls };
}
