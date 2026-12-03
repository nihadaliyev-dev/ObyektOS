import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { evaluateAnomalies, parseAnomalyReasons } from "../src/lib/engines/anomaly-engine";
import { computeProjectFinancials } from "../src/lib/engines/finance-engine";
import { PROJECTS } from "./seed-data";
import { buildEstimateLines } from "./seed-estimates";
import { SEED_THRESHOLDS, buildProjectExpenses, createSeedRandom, type EstimateRow } from "./seed-expenses";

const NOW = new Date("2026-12-03T10:00:00Z");

function buildAll() {
  const random = createSeedRandom(20260601);
  return PROJECTS.map((project, projectIndex) => {
    const estimateRows: EstimateRow[] = buildEstimateLines(project).map((line, i) => ({ id: `p${projectIndex}_e${i}`, line }));
    const expenses = buildProjectExpenses({
      project, projectIndex, organizationId: "org", projectId: `p${projectIndex}`, ownerId: "owner", foremanId: "foreman",
      estimateRows, now: NOW, random,
    });
    return { project, estimateRows, expenses };
  });
}

const flagged = (rows: Prisma.ExpenseCreateManyInput[]) => rows.filter((r) => r.isAnomaly);

describe("demo seed expenses", () => {
  const all = buildAll();

  it("builds without throwing (each demo anomaly triggers exactly its intended rule)", () => {
    expect(all).toHaveLength(3);
  });

  it("puts exactly the 3 intended pending anomalies on Ağ Şəhər", () => {
    const [agSeher] = all;
    const anomalies = flagged(agSeher!.expenses);
    expect(anomalies.map((a) => [a.status, a.anomalySeverity, parseAnomalyReasons(a.anomalyReasons).map((r) => r.code)])).toEqual([
      ["PENDING_APPROVAL", "CRITICAL", ["PRICE_SPIKE"]],
      ["PENDING_APPROVAL", "WARNING", ["QTY_OVERRUN"]],
      ["PENDING_APPROVAL", "CRITICAL", ["DUPLICATE_RECEIPT"]],
    ]);
    const messages = anomalies.flatMap((a) => parseAnomalyReasons(a.anomalyReasons).map((r) => r.messageAz));
    expect(messages[0]).toBe("Vahid qiymət smetadan 31.8% bahadır (Plan: 8.50 ₼, Fakt: 11.20 ₼).");
    expect(messages[1]).toBe("Ümumi miqdar smeta limitini 15.6% aşır (Plan: 45 ədəd, Fakt: 52 ədəd).");
  });

  it("links the duplicate to the id of the original approved 480 ₼ invoice", () => {
    const rows = all[0]!.expenses;
    const dup = flagged(rows).find((r) => parseAnomalyReasons(r.anomalyReasons)[0]?.code === "DUPLICATE_RECEIPT");
    const originalId = parseAnomalyReasons(dup?.anomalyReasons)[0]?.expectedValue;
    const original = rows.find((r) => r.id === originalId);
    expect(original).toMatchObject({ status: "APPROVED", totalAmount: "480.00" });
  });

  it("keeps the other projects anomaly-free and their pending batch clean per the engine", () => {
    expect(flagged(all[1]!.expenses)).toEqual([]);
    expect(flagged(all[2]!.expenses)).toEqual([]);
    const { expenses, estimateRows } = all[1]!;
    const pending = expenses.filter((e) => e.status === "PENDING_APPROVAL");
    expect(pending).toHaveLength(2);
    for (const row of pending) {
      const line = estimateRows.find((r) => r.id === row.estimateItemId)!.line;
      const others = expenses.filter((e) => e !== row && e.estimateItemId === row.estimateItemId);
      const result = evaluateAnomalies({
        expense: { batchId: row.batchId ?? null, estimateItemId: row.estimateItemId ?? null, itemName: row.itemName, vendorName: row.vendorName ?? null,
          quantity: String(row.quantity), unitPrice: String(row.unitPrice), totalAmount: String(row.totalAmount), aiConfidence: "0.930", expenseDate: row.expenseDate as Date },
        estimateItem: { plannedQty: line.plannedQty, unitCostPrice: line.unitCostPrice, unit: line.unit },
        thresholds: SEED_THRESHOLDS,
        otherQtyOnEstimateItem: others.reduce((acc, e) => acc + Number(e.quantity), 0).toFixed(3),
        recentExpenses: [],
      });
      expect(result.isAnomaly).toBe(false);
    }
  });

  it("never prices approved history above the 10% anomaly threshold", () => {
    for (const { expenses, estimateRows } of all) {
      for (const e of expenses.filter((x) => x.status === "APPROVED")) {
        const line = estimateRows.find((r) => r.id === e.estimateItemId)!.line;
        expect(Number(e.unitPrice)).toBeLessThanOrEqual(Number(line.unitCostPrice.times("1.10").toFixed(2)));
      }
    }
  });

  it("produces believable project financials (healthy margins, spend tracking progress)", () => {
    for (const { project, estimateRows, expenses } of all) {
      const sumStatus = (status: string) =>
        expenses.filter((e) => e.status === status).reduce((acc, e) => acc + Number(e.totalAmount), 0).toFixed(2);
      const f = computeProjectFinancials({
        estimateLines: estimateRows.map((r) => r.line),
        expenseTotals: { APPROVED: sumStatus("APPROVED"), PENDING_APPROVAL: sumStatus("PENDING_APPROVAL") },
        ledgerTotals: {},
        clientPaidTotal: project.payments.reduce((acc, p) => acc + Number(p.amount), 0).toFixed(2),
      });
      expect(f.projectedMarginPct!.toNumber()).toBeGreaterThan(20);
      expect(f.budgetRemaining.isPositive()).toBe(true);
      expect(f.clientReceivable.isPositive()).toBe(true);
    }
  });

  it("is deterministic across runs (apart from generated ids)", () => {
    const strip = (rows: Prisma.ExpenseCreateManyInput[]) => rows.map(({ id: _id, batchId: _b, anomalyReasons: _r, ...rest }) => rest);
    expect(strip(buildAll()[0]!.expenses)).toEqual(strip(buildAll()[0]!.expenses));
  });
});
