/**
 * Financial Control Engine — pure, deterministic, decimal-safe.
 *
 * Inputs are raw aggregates collected by `src/lib/dal/analytics.ts`; this module owns every
 * business formula so it can be unit-tested without a database.
 *
 *   ContractValue        = Σ round(plannedQty × unitClientPrice)
 *   PlannedInternalCost  = Σ round(plannedQty × unitCostPrice)
 *   ProjectedGrossProfit = ContractValue − PlannedInternalCost
 *   ProjectedMarginPct   = ProjectedGrossProfit / ContractValue × 100
 *   ActualApprovedCost   = Σ approved expenses + Σ worker ADVANCE + Σ worker PAYOUT
 *   PendingCost          = Σ pending expenses
 *   BudgetRemaining      = PlannedInternalCost − ActualApprovedCost
 *   BudgetUsedPct        = ActualApprovedCost / PlannedInternalCost × 100
 *   LiveEstimatedProfit  = ContractValue − max(PlannedInternalCost, ActualApprovedCost)
 *   ClientReceivable     = ContractValue − ClientPaidTotal
 *   ProjectCashflow      = ClientPaidTotal − ActualApprovedCost
 */
import type { WorkerLedgerType } from "@prisma/client";
import {
  Decimal,
  type DecimalLike,
  add,
  lineTotal,
  maxDecimal,
  percentOf,
  roundMoney,
  sub,
  sum,
  toDecimal,
} from "@/lib/money";

export interface EstimateLineInput {
  plannedQty: DecimalLike;
  unitCostPrice: DecimalLike;
  unitClientPrice: DecimalLike;
}

export interface FinanceInputs {
  estimateLines: readonly EstimateLineInput[];
  expenseTotals: { APPROVED?: DecimalLike | null; PENDING_APPROVAL?: DecimalLike | null; REJECTED?: DecimalLike | null };
  ledgerTotals: Partial<Record<WorkerLedgerType, DecimalLike | null>>;
  clientPaidTotal: DecimalLike | null;
}

export interface ProjectFinancials {
  contractValue: Decimal;
  plannedInternalCost: Decimal;
  projectedGrossProfit: Decimal;
  projectedMarginPct: Decimal | null;
  approvedExpenses: Decimal;
  workerCashOut: Decimal;
  actualApprovedCost: Decimal;
  pendingCost: Decimal;
  budgetRemaining: Decimal;
  budgetUsedPct: Decimal | null;
  liveEstimatedProfit: Decimal;
  liveMarginPct: Decimal | null;
  clientPaidTotal: Decimal;
  clientReceivable: Decimal;
  projectCashflow: Decimal;
}

export function computeProjectFinancials(inputs: FinanceInputs): ProjectFinancials {
  const contractValue = sum(inputs.estimateLines, (l) => lineTotal(l.plannedQty, l.unitClientPrice));
  const plannedInternalCost = sum(inputs.estimateLines, (l) => lineTotal(l.plannedQty, l.unitCostPrice));
  const projectedGrossProfit = sub(contractValue, plannedInternalCost);

  const approvedExpenses = roundMoney(toDecimal(inputs.expenseTotals.APPROVED));
  const workerCashOut = roundMoney(add(inputs.ledgerTotals.ADVANCE ?? 0, inputs.ledgerTotals.PAYOUT ?? 0));
  const actualApprovedCost = add(approvedExpenses, workerCashOut);
  const pendingCost = roundMoney(toDecimal(inputs.expenseTotals.PENDING_APPROVAL));

  const liveEstimatedProfit = sub(contractValue, maxDecimal(plannedInternalCost, actualApprovedCost));
  const clientPaidTotal = roundMoney(toDecimal(inputs.clientPaidTotal));

  return {
    contractValue,
    plannedInternalCost,
    projectedGrossProfit,
    projectedMarginPct: percentOf(projectedGrossProfit, contractValue),
    approvedExpenses,
    workerCashOut,
    actualApprovedCost,
    pendingCost,
    budgetRemaining: sub(plannedInternalCost, actualApprovedCost),
    budgetUsedPct: percentOf(actualApprovedCost, plannedInternalCost),
    liveEstimatedProfit,
    liveMarginPct: percentOf(liveEstimatedProfit, contractValue),
    clientPaidTotal,
    clientReceivable: sub(contractValue, clientPaidTotal),
    projectCashflow: sub(clientPaidTotal, actualApprovedCost),
  };
}

const ADDITIVE_KEYS = [
  "contractValue",
  "plannedInternalCost",
  "projectedGrossProfit",
  "approvedExpenses",
  "workerCashOut",
  "actualApprovedCost",
  "pendingCost",
  "budgetRemaining",
  "liveEstimatedProfit",
  "clientPaidTotal",
  "clientReceivable",
  "projectCashflow",
] as const satisfies readonly (keyof ProjectFinancials)[];

/** Portfolio totals: sums additive metrics and recomputes the ratios from the sums (never averages percentages). */
export function aggregateFinancials(list: readonly ProjectFinancials[]): ProjectFinancials {
  const totals = Object.fromEntries(ADDITIVE_KEYS.map((k) => [k, sum(list, (f) => f[k])])) as Record<(typeof ADDITIVE_KEYS)[number], Decimal>;
  return {
    ...totals,
    projectedMarginPct: percentOf(totals.projectedGrossProfit, totals.contractValue),
    budgetUsedPct: percentOf(totals.actualApprovedCost, totals.plannedInternalCost),
    liveMarginPct: percentOf(totals.liveEstimatedProfit, totals.contractValue),
  };
}

/* ---------- Project progress & health ---------- */

/** Overall completion = simple average of stage progress (0–100), rounded. */
export function projectProgressPct(stages: readonly { progressPct: number }[]): number {
  if (stages.length === 0) return 0;
  const total = stages.reduce((acc, s) => acc + Math.min(100, Math.max(0, s.progressPct)), 0);
  return Math.round(total / stages.length);
}

export type ProjectHealth = "HEALTHY" | "AT_RISK" | "LOSS";

/** How far spend may run ahead of physical progress before a project is flagged AT_RISK. */
export const SPEND_AHEAD_TOLERANCE_PCT = 15;

/**
 * LOSS     — live estimated profit is negative.
 * AT_RISK  — budget is overrun, or spend runs > 15 points ahead of physical progress.
 * HEALTHY  — otherwise.
 */
export function assessProjectHealth(f: ProjectFinancials, progressPct: number): ProjectHealth {
  if (f.liveEstimatedProfit.isNegative()) return "LOSS";
  if (f.budgetRemaining.isNegative()) return "AT_RISK";
  if (f.budgetUsedPct && f.budgetUsedPct.minus(progressPct).gt(SPEND_AHEAD_TOLERANCE_PCT)) return "AT_RISK";
  return "HEALTHY";
}

/* ---------- Worker balances ---------- */

export interface WorkerBalance {
  earned: Decimal;
  advances: Decimal;
  payouts: Decimal;
  deductions: Decimal;
  paidOut: Decimal;
  /** Positive = company owes the worker; negative = worker holds unworked advance ("avans borcu"). */
  balance: Decimal;
  status: "COMPANY_OWES" | "WORKER_OWES" | "SETTLED";
}

export function computeWorkerBalance(totals: Partial<Record<WorkerLedgerType, DecimalLike | null>>): WorkerBalance {
  const earned = roundMoney(toDecimal(totals.WORK_COMPLETED));
  const advances = roundMoney(toDecimal(totals.ADVANCE));
  const payouts = roundMoney(toDecimal(totals.PAYOUT));
  const deductions = roundMoney(toDecimal(totals.DEDUCTION));
  const paidOut = add(advances, payouts, deductions);
  const balance = sub(earned, paidOut);
  const status = balance.isZero() ? "SETTLED" : balance.isPositive() ? "COMPANY_OWES" : "WORKER_OWES";
  return { earned, advances, payouts, deductions, paidOut, balance, status };
}

/** Groups `groupBy(["workerId","type"])` rows into a balance per worker. */
export function computeWorkerBalances(
  rows: readonly { workerId: string; type: WorkerLedgerType; _sum: { amount: DecimalLike | null } }[],
): Map<string, WorkerBalance> {
  const byWorker = new Map<string, Partial<Record<WorkerLedgerType, Decimal>>>();
  for (const row of rows) {
    const entry = byWorker.get(row.workerId) ?? {};
    entry[row.type] = add(entry[row.type] ?? 0, row._sum.amount ?? 0);
    byWorker.set(row.workerId, entry);
  }
  return new Map([...byWorker].map(([workerId, totals]) => [workerId, computeWorkerBalance(totals)]));
}

/* ---------- Monthly cashflow ---------- */

export interface CashflowPoint {
  month: string; // "YYYY-MM"
  inflow: Decimal;
  outflow: Decimal;
  net: Decimal;
  cumulative: Decimal;
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Buckets dated amounts into calendar months from `since` through `until` (inclusive), filling empty months. */
export function buildMonthlyCashflow(
  rows: { inflows: readonly { date: Date; amount: DecimalLike }[]; outflows: readonly { date: Date; amount: DecimalLike }[] },
  since: Date,
  until: Date = new Date(),
): CashflowPoint[] {
  const months: string[] = [];
  const cursor = new Date(since.getFullYear(), since.getMonth(), 1);
  const end = new Date(until.getFullYear(), until.getMonth(), 1);
  while (cursor <= end) {
    months.push(monthKey(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  const inflow = new Map<string, Decimal>();
  const outflow = new Map<string, Decimal>();
  for (const r of rows.inflows) inflow.set(monthKey(r.date), add(inflow.get(monthKey(r.date)) ?? 0, r.amount));
  for (const r of rows.outflows) outflow.set(monthKey(r.date), add(outflow.get(monthKey(r.date)) ?? 0, r.amount));

  let cumulative = new Decimal(0);
  return months.map((month) => {
    const i = roundMoney(inflow.get(month) ?? 0);
    const o = roundMoney(outflow.get(month) ?? 0);
    const net = sub(i, o);
    cumulative = cumulative.plus(net);
    return { month, inflow: i, outflow: o, net, cumulative };
  });
}

/* ---------- Serialization for Client Components ---------- */

export type Serialized<T> = { [K in keyof T]: T[K] extends Decimal ? string : T[K] extends Decimal | null ? string | null : T[K] };

/** Decimal → fixed-2 string so values can cross the Server → Client Component boundary. */
export function serializeDecimals<T extends object>(obj: T): Serialized<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) out[k] = v instanceof Decimal ? v.toFixed(2) : v;
  return out as Serialized<T>;
}
