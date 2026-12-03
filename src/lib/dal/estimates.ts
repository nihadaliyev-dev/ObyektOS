import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { EstimateItemInput } from "@/lib/validation/domain";
import { writeAudit } from "./audit";
import { getScopeWith } from "./context";
import { InvalidStateError, NotFoundError } from "./errors";
import { projectScope, viaProjectScope } from "./scope";

/** Full estimate incl. internal cost and client prices — finance roles only. */
export async function listEstimateItems(projectId: string) {
  const ctx = await getScopeWith("finance:view");
  return prisma.estimateItem.findMany({
    where: { projectId, ...viaProjectScope(ctx) },
    orderBy: [{ stage: { orderIndex: "asc" } }, { createdAt: "asc" }],
    include: { stage: { select: { id: true, name: true, orderIndex: true } } },
  });
}

/**
 * Minimal estimate lines for linking expenses (web form, Telegram bot, AI matcher).
 * Excludes client prices. Includes the planned unit cost for the AI matcher and finance users —
 * DTOs (`toEstimateOption`) strip it before anything reaches a FOREMAN's browser.
 */
export async function listEstimateItemsForLinking(projectId: string) {
  const ctx = await getScopeWith("expense:create");
  return prisma.estimateItem.findMany({
    where: { projectId, ...viaProjectScope(ctx) },
    orderBy: [{ stage: { orderIndex: "asc" } }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      category: true,
      unit: true,
      plannedQty: true,
      unitCostPrice: true,
      stage: { select: { name: true } },
    },
  });
}

/** Validates that stage and catalog references belong to the same project / organization. */
async function assertReferences(
  tx: Prisma.TransactionClient,
  organizationId: string,
  projectId: string,
  input: Pick<EstimateItemInput, "stageId" | "catalogItemId">,
) {
  if (input.stageId) {
    const stage = await tx.projectStage.findFirst({ where: { id: input.stageId, projectId }, select: { id: true } });
    if (!stage) throw new InvalidStateError("Stage not in project", "Seçilmiş mərhələ bu obyektə aid deyil.");
  }
  if (input.catalogItemId) {
    const item = await tx.catalogItem.findFirst({ where: { id: input.catalogItemId, organizationId }, select: { id: true } });
    if (!item) throw new InvalidStateError("Catalog item not in org", "Seçilmiş kataloq elementi tapılmadı.");
  }
}

async function assertProjectForEstimate(tx: Prisma.TransactionClient, ctx: Parameters<typeof projectScope>[0], projectId: string) {
  const project = await tx.project.findFirst({ where: { id: projectId, ...projectScope(ctx) }, select: { id: true } });
  if (!project) throw new NotFoundError("Project");
}

export async function createEstimateItem(projectId: string, input: EstimateItemInput) {
  const ctx = await getScopeWith("estimate:manage");
  return prisma.$transaction(async (tx) => {
    await assertProjectForEstimate(tx, ctx, projectId);
    await assertReferences(tx, ctx.organizationId, projectId, input);
    const item = await tx.estimateItem.create({ data: { ...input, projectId }, select: { id: true } });
    await writeAudit(tx, ctx, "ESTIMATE_UPDATED", "EstimateItem", item.id, { projectId, change: "created" });
    return item;
  });
}

export async function updateEstimateItem(itemId: string, input: EstimateItemInput) {
  const ctx = await getScopeWith("estimate:manage");
  return prisma.$transaction(async (tx) => {
    const existing = await tx.estimateItem.findFirst({ where: { id: itemId, ...viaProjectScope(ctx) }, select: { id: true, projectId: true } });
    if (!existing) throw new NotFoundError("EstimateItem");
    await assertReferences(tx, ctx.organizationId, existing.projectId, input);
    await tx.estimateItem.update({ where: { id: existing.id }, data: input });
    await writeAudit(tx, ctx, "ESTIMATE_UPDATED", "EstimateItem", existing.id, { projectId: existing.projectId, change: "updated" });
    return { id: existing.id, projectId: existing.projectId };
  });
}

/** Linked expenses keep their history; their estimateItemId becomes null (onDelete: SetNull). */
export async function deleteEstimateItem(itemId: string) {
  const ctx = await getScopeWith("estimate:manage");
  return prisma.$transaction(async (tx) => {
    const existing = await tx.estimateItem.findFirst({ where: { id: itemId, ...viaProjectScope(ctx) }, select: { id: true, projectId: true, name: true } });
    if (!existing) throw new NotFoundError("EstimateItem");
    await tx.estimateItem.delete({ where: { id: existing.id } });
    await writeAudit(tx, ctx, "ESTIMATE_UPDATED", "EstimateItem", existing.id, { projectId: existing.projectId, change: "deleted", name: existing.name });
    return { projectId: existing.projectId };
  });
}

/**
 * Inserts many estimate lines at once (auto-estimate generator).
 * `replaceExisting` removes current lines first — linked expenses are kept and unlinked.
 */
export async function bulkInsertEstimateItems(projectId: string, items: EstimateItemInput[], options: { replaceExisting: boolean }) {
  const ctx = await getScopeWith("estimate:manage");
  return prisma.$transaction(async (tx) => {
    await assertProjectForEstimate(tx, ctx, projectId);
    for (const item of items) await assertReferences(tx, ctx.organizationId, projectId, item);
    if (options.replaceExisting) await tx.estimateItem.deleteMany({ where: { projectId } });
    const { count } = await tx.estimateItem.createMany({ data: items.map((i) => ({ ...i, projectId })) });
    await writeAudit(tx, ctx, "ESTIMATE_GENERATED", "Project", projectId, { count, replaced: options.replaceExisting });
    return { count };
  });
}
