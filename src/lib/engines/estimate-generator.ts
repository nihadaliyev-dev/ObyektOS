/**
 * Area-based auto-estimator ("5 dəqiqəlik smeta").
 *
 * plannedQty = areaSqm × catalog qtyPerSqm[package]
 *   - discrete units (ədəd, kisə, reys, komplekt, vedrə, ...) are rounded UP to whole pieces
 *   - continuous units (m², metr, kq, ...) are rounded to 1 decimal
 * Catalog items without a multiplier for the selected package are skipped.
 * Each line is attached to the project stage whose name matches the item's defaultStageName.
 */
import type { CostCategory } from "@prisma/client";
import { Decimal, type DecimalLike, lineTotal, mul, roundQty, sub, sum, toDecimal, toMoneyString, toQtyString } from "@/lib/money";

export type AutoPackage = "ECONOMY" | "STANDARD" | "PREMIUM";

export const DISCRETE_UNITS: ReadonlySet<string> = new Set(["ədəd", "kisə", "reys", "komplekt", "vedrə", "rulon", "qutu", "dəst"]);

export interface GeneratorCatalogItem {
  id: string;
  name: string;
  category: CostCategory;
  unit: string;
  defaultCostPrice: DecimalLike;
  defaultClientPrice: DecimalLike;
  defaultStageName: string | null;
  qtyPerSqmEconomy: DecimalLike | null;
  qtyPerSqmStandard: DecimalLike | null;
  qtyPerSqmPremium: DecimalLike | null;
}

export interface GeneratedEstimateLine {
  catalogItemId: string;
  stageId: string | null;
  name: string;
  category: CostCategory;
  unit: string;
  plannedQty: string;
  unitCostPrice: string;
  unitClientPrice: string;
}

export interface GeneratedEstimate {
  lines: GeneratedEstimateLine[];
  skipped: { catalogItemId: string; name: string; reason: "NO_MULTIPLIER" | "ZERO_QTY" }[];
  totals: { contractValue: Decimal; plannedInternalCost: Decimal; projectedGrossProfit: Decimal };
}

function multiplierFor(item: GeneratorCatalogItem, pkg: AutoPackage): DecimalLike | null {
  if (pkg === "ECONOMY") return item.qtyPerSqmEconomy;
  if (pkg === "PREMIUM") return item.qtyPerSqmPremium;
  return item.qtyPerSqmStandard;
}

export function plannedQtyForArea(areaSqm: DecimalLike, perSqm: DecimalLike, unit: string): Decimal {
  const raw = mul(areaSqm, perSqm);
  if (DISCRETE_UNITS.has(unit.trim().toLocaleLowerCase("az"))) return raw.ceil();
  return roundQty(raw.toDecimalPlaces(1, Decimal.ROUND_HALF_UP));
}

const normalizeStage = (s: string) => s.trim().toLocaleLowerCase("az");

export function generateEstimate(params: {
  areaSqm: DecimalLike;
  packageType: AutoPackage;
  catalog: readonly GeneratorCatalogItem[];
  stages: readonly { id: string; name: string }[];
}): GeneratedEstimate {
  const area = toDecimal(params.areaSqm);
  if (area.lte(0)) throw new RangeError("areaSqm must be positive");
  const stageByName = new Map(params.stages.map((s) => [normalizeStage(s.name), s.id]));

  const lines: GeneratedEstimateLine[] = [];
  const skipped: GeneratedEstimate["skipped"] = [];
  for (const item of params.catalog) {
    const perSqm = multiplierFor(item, params.packageType);
    if (perSqm === null || perSqm === undefined || toDecimal(perSqm).lte(0)) {
      skipped.push({ catalogItemId: item.id, name: item.name, reason: "NO_MULTIPLIER" });
      continue;
    }
    const qty = plannedQtyForArea(area, perSqm, item.unit);
    if (qty.lte(0)) {
      skipped.push({ catalogItemId: item.id, name: item.name, reason: "ZERO_QTY" });
      continue;
    }
    lines.push({
      catalogItemId: item.id,
      stageId: item.defaultStageName ? (stageByName.get(normalizeStage(item.defaultStageName)) ?? null) : null,
      name: item.name,
      category: item.category,
      unit: item.unit,
      plannedQty: toQtyString(qty),
      unitCostPrice: toMoneyString(item.defaultCostPrice),
      unitClientPrice: toMoneyString(item.defaultClientPrice),
    });
  }

  const contractValue = sum(lines, (l) => lineTotal(l.plannedQty, l.unitClientPrice));
  const plannedInternalCost = sum(lines, (l) => lineTotal(l.plannedQty, l.unitCostPrice));
  return { lines, skipped, totals: { contractValue, plannedInternalCost, projectedGrossProfit: sub(contractValue, plannedInternalCost) } };
}
