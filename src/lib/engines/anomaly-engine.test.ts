import { describe, expect, it } from "vitest";
import { evaluateAnomalies, parseAnomalyReasons, textSimilarity, type AnomalyContext, type ExpenseDraft } from "./anomaly-engine";

const NOW = new Date("2026-06-15T12:00:00Z");
const HOUR = 60 * 60 * 1000;

const thresholds = { priceAnomalyPct: "10.00", qtyAnomalyPct: "10.00", unbudgetedLimitAzn: "200.00" };

function draft(overrides: Partial<ExpenseDraft> = {}): ExpenseDraft {
  return {
    id: null,
    batchId: null,
    estimateItemId: "est_cement",
    itemName: "Norm Sement 400",
    vendorName: "Dərnəgül Tikinti Bazarı, Mağaza 14",
    quantity: "10",
    unitPrice: "8.50",
    totalAmount: "85.00",
    aiConfidence: null,
    expenseDate: NOW,
    ...overrides,
  };
}

function ctx(overrides: Partial<AnomalyContext> = {}, expense: Partial<ExpenseDraft> = {}): AnomalyContext {
  return {
    expense: draft(expense),
    estimateItem: { plannedQty: "45", unitCostPrice: "8.50", unit: "kisə" },
    thresholds,
    otherQtyOnEstimateItem: "0",
    recentExpenses: [],
    ...overrides,
  };
}

const codes = (c: AnomalyContext) => evaluateAnomalies(c).reasons.map((r) => r.code);

describe("clean expense", () => {
  it("raises nothing for an on-plan purchase", () => {
    expect(evaluateAnomalies(ctx())).toEqual({ isAnomaly: false, severity: null, reasons: [] });
  });
});

describe("PRICE_SPIKE", () => {
  it("flags the demo case 11.20 vs 8.50 as CRITICAL (+31.8%)", () => {
    const r = evaluateAnomalies(ctx({}, { unitPrice: "11.20", totalAmount: "112.00" }));
    expect(r.severity).toBe("CRITICAL");
    expect(r.reasons[0]).toMatchObject({ code: "PRICE_SPIKE", severity: "CRITICAL", expectedValue: "8.50", actualValue: "11.20" });
    expect(r.reasons[0]?.messageAz).toBe("Vahid qiymət smetadan 31.8% bahadır (Plan: 8.50 ₼, Fakt: 11.20 ₼).");
  });

  it("does not flag exactly at the threshold (+10%)", () => {
    expect(codes(ctx({}, { unitPrice: "9.35", totalAmount: "93.50" }))).not.toContain("PRICE_SPIKE");
  });

  it("flags just above the threshold as WARNING", () => {
    const r = evaluateAnomalies(ctx({}, { unitPrice: "9.36", totalAmount: "93.60" }));
    expect(r.reasons).toHaveLength(1);
    expect(r.reasons[0]).toMatchObject({ code: "PRICE_SPIKE", severity: "WARNING" });
  });

  it("becomes CRITICAL at exactly +25%", () => {
    const r = evaluateAnomalies(ctx({ estimateItem: { plannedQty: "100", unitCostPrice: "10.00", unit: "ədəd" } }, { unitPrice: "12.50", totalAmount: "125.00" }));
    expect(r.reasons[0]).toMatchObject({ code: "PRICE_SPIKE", severity: "CRITICAL" });
  });

  it("respects a custom organization threshold", () => {
    const strict = { ...thresholds, priceAnomalyPct: "5.00" };
    expect(codes(ctx({ thresholds: strict }, { unitPrice: "9.00", totalAmount: "90.00" }))).toContain("PRICE_SPIKE");
  });

  it("is skipped when the expense is not linked or the plan price is zero", () => {
    expect(codes(ctx({ estimateItem: null }, { estimateItemId: null, unitPrice: "50", totalAmount: "50" }))).not.toContain("PRICE_SPIKE");
    expect(codes(ctx({ estimateItem: { plannedQty: "10", unitCostPrice: "0", unit: "ədəd" } }, { unitPrice: "5", totalAmount: "50" }))).not.toContain("PRICE_SPIKE");
  });
});

describe("QTY_OVERRUN", () => {
  it("flags the demo drywall case 38 + 14 vs 45 as WARNING (+15.6%)", () => {
    const r = evaluateAnomalies(
      ctx(
        { estimateItem: { plannedQty: "45", unitCostPrice: "14.00", unit: "ədəd" }, otherQtyOnEstimateItem: "38" },
        { itemName: "Alçıpan 12.5 mm", quantity: "14", unitPrice: "14.20", totalAmount: "198.80" },
      ),
    );
    expect(r.reasons).toHaveLength(1);
    expect(r.reasons[0]).toMatchObject({ code: "QTY_OVERRUN", severity: "WARNING", expectedValue: "45.000", actualValue: "52.000" });
    expect(r.reasons[0]?.messageAz).toBe("Ümumi miqdar smeta limitini 15.6% aşır (Plan: 45 ədəd, Fakt: 52 ədəd).");
  });

  it("does not flag at exactly plan + 10%", () => {
    expect(codes(ctx({ estimateItem: { plannedQty: "100", unitCostPrice: "1", unit: "metr" }, otherQtyOnEstimateItem: "100" }, { quantity: "10", unitPrice: "1", totalAmount: "10" }))).not.toContain("QTY_OVERRUN");
  });

  it("becomes CRITICAL at exactly +20%", () => {
    const r = evaluateAnomalies(ctx({ estimateItem: { plannedQty: "100", unitCostPrice: "1", unit: "metr" }, otherQtyOnEstimateItem: "100" }, { quantity: "20", unitPrice: "1", totalAmount: "20" }));
    expect(r.reasons[0]).toMatchObject({ code: "QTY_OVERRUN", severity: "CRITICAL" });
  });

  it("handles fractional quantities exactly", () => {
    const c = ctx({ estimateItem: { plannedQty: "12.5", unitCostPrice: "20", unit: "m²" }, otherQtyOnEstimateItem: "12.4" }, { quantity: "1.351", unitPrice: "20", totalAmount: "27.02" });
    // 13.751 > 13.75 limit by 0.001
    expect(codes(c)).toContain("QTY_OVERRUN");
  });
});

describe("DUPLICATE_RECEIPT", () => {
  const original = { id: "exp_1", itemName: "Dartma tavan quraşdırılması", vendorName: "Tavan Studio MMC", totalAmount: "480.00", expenseDate: new Date(NOW.getTime() - 18 * HOUR) };
  const dup = { estimateItemId: "est_ceiling", itemName: "Dartma tavan quraşdırılması", vendorName: "Tavan Studio MMC", quantity: "30", unitPrice: "16.00", totalAmount: "480.00" };
  const ceilingItem = { plannedQty: "108.8", unitCostPrice: "16.00", unit: "m²" };

  it("flags the demo 480 ₼ duplicate as CRITICAL", () => {
    const r = evaluateAnomalies(ctx({ estimateItem: ceilingItem, recentExpenses: [original] }, dup));
    expect(r.severity).toBe("CRITICAL");
    expect(r.reasons).toEqual([
      {
        code: "DUPLICATE_RECEIPT",
        severity: "CRITICAL",
        messageAz: "Son 24 saat ərzində eyni məbləğli oxşar qaimə artıq qeydə alınıb — təkrar qaimə riski.",
        expectedValue: "exp_1",
        actualValue: "480.00",
      },
    ]);
  });

  it("matches by vendor alone (case/punctuation-insensitive) within 2% amount tolerance", () => {
    const other = { ...original, itemName: "Tamam başqa ad", vendorName: "tavan studio mmc." , totalAmount: "470.40" };
    expect(codes(ctx({ estimateItem: ceilingItem, recentExpenses: [other] }, dup))).toContain("DUPLICATE_RECEIPT");
  });

  it("matches by similar item name when vendor is unknown", () => {
    const other = { ...original, vendorName: null, itemName: "Dartma tavan quraşdırılması — yataq otağı" };
    expect(codes(ctx({ estimateItem: ceilingItem, recentExpenses: [other] }, { ...dup, vendorName: null }))).toContain("DUPLICATE_RECEIPT");
  });

  it("ignores amounts outside 2%, older than 24h, different vendor+name, itself and same batch", () => {
    const cases = [
      { ...original, totalAmount: "470.00" },
      { ...original, expenseDate: new Date(NOW.getTime() - 25 * HOUR) },
      { ...original, vendorName: "Başqa MMC", itemName: "Elektrik naqili" },
    ];
    for (const other of cases) expect(codes(ctx({ estimateItem: ceilingItem, recentExpenses: [other] }, dup))).not.toContain("DUPLICATE_RECEIPT");
    expect(codes(ctx({ estimateItem: ceilingItem, recentExpenses: [original] }, { ...dup, id: "exp_1" }))).not.toContain("DUPLICATE_RECEIPT");
    expect(codes(ctx({ estimateItem: ceilingItem, recentExpenses: [{ ...original, batchId: "b1" }] }, { ...dup, batchId: "b1" }))).not.toContain("DUPLICATE_RECEIPT");
  });

  it("also looks forward in time (±24h window)", () => {
    const later = { ...original, expenseDate: new Date(NOW.getTime() + 5 * HOUR) };
    expect(codes(ctx({ estimateItem: ceilingItem, recentExpenses: [later] }, dup))).toContain("DUPLICATE_RECEIPT");
  });
});

describe("UNBUDGETED_HIGH_EXPENSE", () => {
  it("flags unlinked expenses at or above the limit", () => {
    const r = evaluateAnomalies(ctx({ estimateItem: null }, { estimateItemId: null, itemName: "Generator icarəsi", quantity: "1", unitPrice: "200", totalAmount: "200.00" }));
    expect(r.reasons).toEqual([
      expect.objectContaining({ code: "UNBUDGETED_HIGH_EXPENSE", severity: "WARNING", messageAz: "Smetada nəzərdə tutulmayan 200.00 ₼ məbləğində plandan kənar xərc." }),
    ]);
  });

  it("ignores small unlinked expenses and linked ones", () => {
    expect(codes(ctx({ estimateItem: null }, { estimateItemId: null, totalAmount: "199.99" }))).toEqual([]);
    expect(codes(ctx({}, { totalAmount: "5000", quantity: "10", unitPrice: "8.50" }))).not.toContain("UNBUDGETED_HIGH_EXPENSE");
  });

  it("formats large amounts with thousands separator", () => {
    const r = evaluateAnomalies(ctx({ estimateItem: null }, { estimateItemId: null, totalAmount: "14520" }));
    expect(r.reasons[0]?.messageAz).toBe("Smetada nəzərdə tutulmayan 14 520.00 ₼ məbləğində plandan kənar xərc.");
  });
});

describe("LOW_AI_CONFIDENCE", () => {
  it("flags AI confidence below 0.75", () => {
    const r = evaluateAnomalies(ctx({}, { aiConfidence: "0.620" }));
    expect(r.reasons).toEqual([
      expect.objectContaining({
        code: "LOW_AI_CONFIDENCE",
        severity: "WARNING",
        messageAz: "Qaimə/səs keyfiyyəti zəifdir (AI etibarlılığı: 62%). Zəhmət olmasa rəqəmləri əllə yoxlayın.",
      }),
    ]);
  });

  it("does not flag at 0.75 or for manual entries", () => {
    expect(codes(ctx({}, { aiConfidence: "0.750" }))).toEqual([]);
    expect(codes(ctx({}, { aiConfidence: null }))).toEqual([]);
  });
});

describe("combined results", () => {
  it("reports every triggered rule and takes the highest severity", () => {
    const r = evaluateAnomalies(ctx({ otherQtyOnEstimateItem: "48" }, { quantity: "2", unitPrice: "9.50", totalAmount: "19.00", aiConfidence: "0.5" }));
    expect(r.reasons.map((x) => x.code)).toEqual(["PRICE_SPIKE", "QTY_OVERRUN", "LOW_AI_CONFIDENCE"]);
    expect(r.severity).toBe("WARNING");
  });
});

describe("helpers", () => {
  it("computes Azerbaijani-aware text similarity", () => {
    expect(textSimilarity("Şpaklyovka Knauf", "şpaklyovka knauf")).toBe(1);
    expect(textSimilarity("Norm Sement 400", "Norm sement 400 (50 kq)")).toBeGreaterThan(0.7);
    expect(textSimilarity("Elektrik naqili", "Kafelyapışdırıcı")).toBeLessThan(0.3);
    expect(textSimilarity("", "abc")).toBe(0);
  });

  it("parses stored reason JSON defensively", () => {
    expect(parseAnomalyReasons(null)).toEqual([]);
    expect(parseAnomalyReasons([{ code: "PRICE_SPIKE", messageAz: "x", severity: "WARNING" }, { bad: true }, 5])).toHaveLength(1);
  });
});
