import { describe, expect, it } from "vitest";
import { generateEstimate, plannedQtyForArea, type GeneratorCatalogItem } from "./estimate-generator";

const catalog: GeneratorCatalogItem[] = [
  { id: "c1", name: "Norm Sement 400", category: "MATERIAL", unit: "kisə", defaultCostPrice: "8.50", defaultClientPrice: "10.50", defaultStageName: "Hörgü/Suvaq", qtyPerSqmEconomy: "0.30", qtyPerSqmStandard: "0.35", qtyPerSqmPremium: "0.40" },
  { id: "c2", name: "Malyar işi", category: "LABOR", unit: "m²", defaultCostPrice: "12.00", defaultClientPrice: "18.00", defaultStageName: "alçıpan/malyar", qtyPerSqmEconomy: "2.6", qtyPerSqmStandard: "2.8", qtyPerSqmPremium: "3.0" },
  { id: "c3", name: "Mərmər pilləkən", category: "SUBCONTRACTOR", unit: "komplekt", defaultCostPrice: "4000", defaultClientPrice: "5500", defaultStageName: null, qtyPerSqmEconomy: null, qtyPerSqmStandard: null, qtyPerSqmPremium: "0.01" },
  { id: "c4", name: "Naməlum mərhələ", category: "OTHER", unit: "metr", defaultCostPrice: "1", defaultClientPrice: "2", defaultStageName: "Dam örtüyü", qtyPerSqmEconomy: "1", qtyPerSqmStandard: "1", qtyPerSqmPremium: "1" },
];
const stages = [
  { id: "s_plaster", name: "Hörgü/Suvaq" },
  { id: "s_paint", name: "Alçıpan/Malyar" },
];

describe("plannedQtyForArea", () => {
  it("rounds discrete units up and continuous units to 1 decimal", () => {
    expect(plannedQtyForArea("128", "0.35", "kisə").toString()).toBe("45"); // 44.8 → 45
    expect(plannedQtyForArea("128", "0.35", "ədəd").toString()).toBe("45");
    expect(plannedQtyForArea("128", "2.8", "m²").toString()).toBe("358.4");
    expect(plannedQtyForArea("95.5", "0.33", "metr").toString()).toBe("31.5"); // 31.515
  });
});

describe("generateEstimate", () => {
  it("builds STANDARD lines from multipliers and maps stages case-insensitively", () => {
    const r = generateEstimate({ areaSqm: "128", packageType: "STANDARD", catalog, stages });
    expect(r.lines.map((l) => [l.catalogItemId, l.plannedQty, l.stageId])).toEqual([
      ["c1", "45.000", "s_plaster"],
      ["c2", "358.400", "s_paint"],
      ["c4", "128.000", null],
    ]);
    expect(r.skipped).toEqual([{ catalogItemId: "c3", name: "Mərmər pilləkən", reason: "NO_MULTIPLIER" }]);
    // 45×10.50 + 358.4×18 + 128×2 = 472.50 + 6451.20 + 256 = 7179.70
    expect(r.totals.contractValue.toFixed(2)).toBe("7179.70");
    // 45×8.50 + 358.4×12 + 128×1 = 382.50 + 4300.80 + 128 = 4811.30
    expect(r.totals.plannedInternalCost.toFixed(2)).toBe("4811.30");
    expect(r.totals.projectedGrossProfit.toFixed(2)).toBe("2368.40");
  });

  it("includes premium-only items for PREMIUM", () => {
    const r = generateEstimate({ areaSqm: "210", packageType: "PREMIUM", catalog, stages });
    expect(r.lines.find((l) => l.catalogItemId === "c3")?.plannedQty).toBe("3.000"); // 2.1 → 3 komplekt
  });

  it("copies prices as fixed strings", () => {
    const r = generateEstimate({ areaSqm: "50", packageType: "ECONOMY", catalog, stages });
    expect(r.lines[0]).toMatchObject({ unitCostPrice: "8.50", unitClientPrice: "10.50", category: "MATERIAL", unit: "kisə" });
  });

  it("rejects a non-positive area", () => {
    expect(() => generateEstimate({ areaSqm: "0", packageType: "STANDARD", catalog, stages })).toThrow();
  });
});
