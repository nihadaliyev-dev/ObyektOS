import "server-only";
import type { CostCategory } from "@prisma/client";
import { getApprovedCostByCategory, getMonthlyCashflowRows } from "@/lib/dal/analytics";
import { buildMonthlyCashflow } from "@/lib/engines/finance-engine";
import { CATEGORY_LABELS, formatMonthAz } from "@/lib/labels";
import { add, roundMoney, toDecimal, type Decimal } from "@/lib/money";

/**
 * Chart series for the executive dashboard. Money is summed with Decimal and only
 * converted to JS numbers at the very end — Recharts needs numbers for geometry, and
 * every value shown as text is re-formatted from the same rounded amount.
 */
const CATEGORY_ORDER: CostCategory[] = ["MATERIAL", "LABOR", "LOGISTICS", "SUBCONTRACTOR", "OTHER"];

export async function getCategoryBreakdown(params: { projectId?: string } = {}) {
  const { expenses, workerCashOut } = await getApprovedCostByCategory(params);
  const totals = new Map<CostCategory, Decimal>();
  for (const e of expenses) if (e.total) totals.set(e.category, add(totals.get(e.category) ?? 0, e.total));
  if (workerCashOut) totals.set("LABOR", add(totals.get("LABOR") ?? 0, workerCashOut));
  return CATEGORY_ORDER.filter((c) => totals.get(c)?.greaterThan(0)).map((c) => ({
    key: c,
    label: CATEGORY_LABELS[c],
    value: roundMoney(totals.get(c) ?? 0).toNumber(),
  }));
}

/** Inflow / outflow for the current month and the `months - 1` before it. */
export async function getCashflowSeries(params: { months?: number; projectId?: string } = {}) {
  const months = params.months ?? 6;
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
  const rows = await getMonthlyCashflowRows({ since, projectId: params.projectId });
  return buildMonthlyCashflow(rows, since, now).map((p) => ({
    month: formatMonthAz(p.month),
    inflow: p.inflow.toNumber(),
    outflow: p.outflow.toNumber(),
  }));
}

export function toChartNumber(value: string | null | undefined): number {
  return toDecimal(value ?? "0").toNumber();
}
