/**
 * Pure (DB-free) helpers that turn seed definitions into estimate lines.
 */
import type { CostCategory } from "@prisma/client";
import { plannedQtyForArea } from "../src/lib/engines/estimate-generator";
import { Decimal, add, lineTotal, sum, toDecimal } from "../src/lib/money";
import { CATALOG, type ProjectSeed, type StageName } from "./seed-data";

export interface EstimateLine {
  catalogKey: string | null;
  name: string;
  category: CostCategory;
  unit: string;
  stage: StageName;
  plannedQty: Decimal;
  unitCostPrice: Decimal;
  unitClientPrice: Decimal;
}

const PACKAGE_INDEX = { ECONOMY: 0, STANDARD: 1, PREMIUM: 2 } as const;

export function buildEstimateLines(project: ProjectSeed): EstimateLine[] {
  const idx = PACKAGE_INDEX[project.packageType];
  const catalogLines: EstimateLine[] = CATALOG.map((c) => ({
    catalogKey: c.key,
    name: c.name,
    category: c.category,
    unit: c.unit,
    stage: c.stage,
    // Same rounding rules as the in-app auto-estimate generator.
    plannedQty: plannedQtyForArea(project.areaSqm, c.perSqm[idx], c.unit),
    unitCostPrice: toDecimal(c.cost),
    unitClientPrice: toDecimal(c.client),
  }));
  const customLines: EstimateLine[] = project.customItems.map((c) => ({
    catalogKey: null,
    name: c.name,
    category: c.category,
    unit: c.unit,
    stage: c.stage,
    plannedQty: toDecimal(c.qty),
    unitCostPrice: toDecimal(c.cost),
    unitClientPrice: toDecimal(c.client),
  }));
  return [...catalogLines, ...customLines];
}

export function estimateTotals(lines: EstimateLine[]) {
  const contract = sum(lines, (l) => lineTotal(l.plannedQty, l.unitClientPrice));
  const plannedCost = sum(lines, (l) => lineTotal(l.plannedQty, l.unitCostPrice));
  return { contract, plannedCost, profit: add(contract, plannedCost.negated()) };
}
