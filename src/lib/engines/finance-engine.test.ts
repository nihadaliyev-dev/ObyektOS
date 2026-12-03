import { describe, expect, it } from "vitest";
import { Decimal } from "@/lib/money";
import {
  aggregateFinancials,
  assessProjectHealth,
  buildMonthlyCashflow,
  computeProjectFinancials,
  computeWorkerBalance,
  computeWorkerBalances,
  projectProgressPct,
  serializeDecimals,
  type FinanceInputs,
} from "./finance-engine";

const s = (d: Decimal | null) => (d === null ? null : d.toFixed(2));

const baseInputs: FinanceInputs = {
  estimateLines: [
    { plannedQty: "100", unitCostPrice: "8.50", unitClientPrice: "10.50" }, // cost 850, client 1050
    { plannedQty: "200", unitCostPrice: "12.00", unitClientPrice: "18.00" }, // cost 2400, client 3600
    { plannedQty: "1", unitCostPrice: "1000.00", unitClientPrice: "1350.00" }, // cost 1000, client 1350
  ],
  expenseTotals: { APPROVED: "2000.00", PENDING_APPROVAL: "300.00", REJECTED: "999.00" },
  ledgerTotals: { ADVANCE: "500.00", PAYOUT: "700.00", WORK_COMPLETED: "1500.00", DEDUCTION: "50.00" },
  clientPaidTotal: "4000.00",
};

describe("computeProjectFinancials", () => {
  const f = computeProjectFinancials(baseInputs);

  it("computes contract, planned cost and projected margin", () => {
    expect(s(f.contractValue)).toBe("6000.00");
    expect(s(f.plannedInternalCost)).toBe("4250.00");
    expect(s(f.projectedGrossProfit)).toBe("1750.00");
    expect(f.projectedMarginPct?.toFixed(4)).toBe("29.1667");
  });

  it("counts approved expenses + worker ADVANCE + PAYOUT as actual cost (not WORK_COMPLETED, DEDUCTION or rejected)", () => {
    expect(s(f.approvedExpenses)).toBe("2000.00");
    expect(s(f.workerCashOut)).toBe("1200.00");
    expect(s(f.actualApprovedCost)).toBe("3200.00");
    expect(s(f.pendingCost)).toBe("300.00");
  });

  it("computes budget usage, live profit, receivable and cashflow", () => {
    expect(s(f.budgetRemaining)).toBe("1050.00");
    expect(f.budgetUsedPct?.toFixed(2)).toBe("75.29");
    expect(s(f.liveEstimatedProfit)).toBe("1750.00"); // max(plan 4250, actual 3200) = plan
    expect(s(f.clientPaidTotal)).toBe("4000.00");
    expect(s(f.clientReceivable)).toBe("2000.00");
    expect(s(f.projectCashflow)).toBe("800.00");
  });

  it("switches live profit to actual cost once spend exceeds the plan (overrun)", () => {
    const over = computeProjectFinancials({ ...baseInputs, expenseTotals: { APPROVED: "5000.00" } });
    expect(s(over.actualApprovedCost)).toBe("6200.00");
    expect(s(over.budgetRemaining)).toBe("-1950.00");
    expect(s(over.liveEstimatedProfit)).toBe("-200.00");
    expect(over.liveMarginPct?.toFixed(2)).toBe("-3.33");
  });

  it("rounds each estimate line to qəpik before summing", () => {
    const f2 = computeProjectFinancials({
      estimateLines: [
        { plannedQty: "1.005", unitCostPrice: "1.00", unitClientPrice: "1.00" },
        { plannedQty: "1.005", unitCostPrice: "1.00", unitClientPrice: "1.00" },
      ],
      expenseTotals: {},
      ledgerTotals: {},
      clientPaidTotal: null,
    });
    expect(s(f2.contractValue)).toBe("2.02"); // 1.01 + 1.01, not round(2.01)
  });

  it("returns null percentages for an empty project instead of dividing by zero", () => {
    const empty = computeProjectFinancials({ estimateLines: [], expenseTotals: {}, ledgerTotals: {}, clientPaidTotal: null });
    expect(empty.projectedMarginPct).toBeNull();
    expect(empty.budgetUsedPct).toBeNull();
    expect(empty.liveMarginPct).toBeNull();
    expect(s(empty.contractValue)).toBe("0.00");
    expect(s(empty.clientReceivable)).toBe("0.00");
  });

  it("accepts Prisma-like Decimal objects", () => {
    const prismaLike = (v: string) => ({ toString: () => v });
    const f3 = computeProjectFinancials({
      estimateLines: [{ plannedQty: prismaLike("10"), unitCostPrice: prismaLike("5"), unitClientPrice: prismaLike("7") }],
      expenseTotals: { APPROVED: prismaLike("12.34") },
      ledgerTotals: {},
      clientPaidTotal: prismaLike("70"),
    });
    expect(s(f3.contractValue)).toBe("70.00");
    expect(s(f3.actualApprovedCost)).toBe("12.34");
    expect(s(f3.clientReceivable)).toBe("0.00");
  });
});

describe("aggregateFinancials", () => {
  it("sums metrics and recomputes ratios from totals (no averaging of percentages)", () => {
    const a = computeProjectFinancials({ estimateLines: [{ plannedQty: "1", unitCostPrice: "90", unitClientPrice: "100" }], expenseTotals: {}, ledgerTotals: {}, clientPaidTotal: null });
    const b = computeProjectFinancials({ estimateLines: [{ plannedQty: "1", unitCostPrice: "500", unitClientPrice: "1000" }], expenseTotals: {}, ledgerTotals: {}, clientPaidTotal: null });
    const total = aggregateFinancials([a, b]);
    expect(s(total.contractValue)).toBe("1100.00");
    expect(s(total.projectedGrossProfit)).toBe("510.00");
    expect(total.projectedMarginPct?.toFixed(2)).toBe("46.36"); // 510/1100, not avg(10%, 50%) = 30%
  });

  it("handles an empty portfolio", () => {
    const total = aggregateFinancials([]);
    expect(s(total.contractValue)).toBe("0.00");
    expect(total.projectedMarginPct).toBeNull();
  });
});

describe("progress & health", () => {
  it("averages stage progress and clamps bad values", () => {
    expect(projectProgressPct([{ progressPct: 100 }, { progressPct: 100 }, { progressPct: 100 }, { progressPct: 90 }, { progressPct: 45 }, { progressPct: 0 }, { progressPct: 0 }])).toBe(62);
    expect(projectProgressPct([])).toBe(0);
    expect(projectProgressPct([{ progressPct: 150 }, { progressPct: -10 }])).toBe(50);
  });

  it("classifies HEALTHY / AT_RISK / LOSS", () => {
    const f = computeProjectFinancials(baseInputs); // 75.29% budget used
    expect(assessProjectHealth(f, 70)).toBe("HEALTHY");
    expect(assessProjectHealth(f, 50)).toBe("AT_RISK"); // spend 25 points ahead of progress
    const over = computeProjectFinancials({ ...baseInputs, expenseTotals: { APPROVED: "3500.00" } });
    expect(assessProjectHealth(over, 100)).toBe("AT_RISK"); // budget overrun but still profitable
    const loss = computeProjectFinancials({ ...baseInputs, expenseTotals: { APPROVED: "5000.00" } });
    expect(assessProjectHealth(loss, 100)).toBe("LOSS");
  });
});

describe("worker balances", () => {
  it("shows a negative balance when the worker holds an unworked advance (avans borcu)", () => {
    const b = computeWorkerBalance({ ADVANCE: "800.00", WORK_COMPLETED: "83.00" });
    expect(s(b.balance)).toBe("-717.00");
    expect(b.status).toBe("WORKER_OWES");
  });

  it("shows a positive balance when the company owes the worker", () => {
    const b = computeWorkerBalance({ WORK_COMPLETED: "1500.00", ADVANCE: "500.00", PAYOUT: "700.00", DEDUCTION: "50.00" });
    expect(s(b.paidOut)).toBe("1250.00");
    expect(s(b.balance)).toBe("250.00");
    expect(b.status).toBe("COMPANY_OWES");
  });

  it("is settled when everything is paid", () => {
    expect(computeWorkerBalance({ WORK_COMPLETED: "1000", ADVANCE: "300", PAYOUT: "700" }).status).toBe("SETTLED");
    expect(computeWorkerBalance({}).status).toBe("SETTLED");
  });

  it("groups ledger groupBy rows per worker", () => {
    const map = computeWorkerBalances([
      { workerId: "w1", type: "ADVANCE", _sum: { amount: "800" } },
      { workerId: "w1", type: "WORK_COMPLETED", _sum: { amount: "83" } },
      { workerId: "w2", type: "WORK_COMPLETED", _sum: { amount: "400" } },
      { workerId: "w2", type: "PAYOUT", _sum: { amount: null } },
    ]);
    expect(s(map.get("w1")?.balance ?? null)).toBe("-717.00");
    expect(s(map.get("w2")?.balance ?? null)).toBe("400.00");
  });
});

describe("monthly cashflow", () => {
  it("buckets by month, fills gaps and accumulates", () => {
    const points = buildMonthlyCashflow(
      {
        inflows: [{ date: new Date(2026, 0, 10), amount: "10000" }, { date: new Date(2026, 2, 5), amount: "5000" }],
        outflows: [{ date: new Date(2026, 0, 20), amount: "3000.50" }, { date: new Date(2026, 1, 1), amount: "4000" }, { date: new Date(2026, 1, 28), amount: "999.50" }],
      },
      new Date(2026, 0, 1),
      new Date(2026, 2, 31),
    );
    expect(points.map((p) => p.month)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(points.map((p) => p.net.toFixed(2))).toEqual(["6999.50", "-4999.50", "5000.00"]);
    expect(points.map((p) => p.cumulative.toFixed(2))).toEqual(["6999.50", "2000.00", "7000.00"]);
  });
});

describe("serializeDecimals", () => {
  it("turns Decimals into fixed strings and keeps nulls", () => {
    const out = serializeDecimals({ a: new Decimal("1.5"), b: null as Decimal | null, c: "x" });
    expect(out).toEqual({ a: "1.50", b: null, c: "x" });
  });
});
