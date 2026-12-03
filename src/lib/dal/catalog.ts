import "server-only";
import type { CostCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { CatalogItemInput } from "@/lib/validation/domain";
import { getScope, getScopeWith } from "./context";
import { NotFoundError } from "./errors";
import { orgScope } from "./scope";

export async function listCatalogItems(params: { category?: CostCategory; search?: string } = {}) {
  const ctx = await getScopeWith("finance:view");
  const search = params.search?.trim();
  return prisma.catalogItem.findMany({
    where: {
      ...orgScope(ctx),
      category: params.category,
      ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
}

/** Lightweight list for pickers (no client prices) — available to every role. */
export async function listCatalogForPicker() {
  const ctx = await getScope();
  return prisma.catalogItem.findMany({
    where: orgScope(ctx),
    orderBy: { name: "asc" },
    select: { id: true, name: true, category: true, unit: true, defaultCostPrice: true, defaultStageName: true },
  });
}

export async function getCatalogItem(id: string) {
  const ctx = await getScopeWith("finance:view");
  const item = await prisma.catalogItem.findFirst({ where: { id, ...orgScope(ctx) } });
  if (!item) throw new NotFoundError("CatalogItem");
  return item;
}

export async function createCatalogItem(input: CatalogItemInput) {
  const ctx = await getScopeWith("catalog:manage");
  return prisma.catalogItem.create({ data: { ...input, organizationId: ctx.organizationId }, select: { id: true } });
}

export async function updateCatalogItem(id: string, input: CatalogItemInput) {
  const ctx = await getScopeWith("catalog:manage");
  const { count } = await prisma.catalogItem.updateMany({ where: { id, ...orgScope(ctx) }, data: input });
  if (count === 0) throw new NotFoundError("CatalogItem");
  return { id };
}

/** Estimate lines keep their own copied prices; the catalog link is set to null on delete. */
export async function deleteCatalogItem(id: string) {
  const ctx = await getScopeWith("catalog:manage");
  const { count } = await prisma.catalogItem.deleteMany({ where: { id, ...orgScope(ctx) } });
  if (count === 0) throw new NotFoundError("CatalogItem");
}
