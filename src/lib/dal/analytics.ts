import "server-only";
import type { CostCategory, ExpenseStatus, Prisma, ProjectStatus, WorkerLedgerType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getScopeWith } from "./context";
import { NotFoundError } from "./errors";
import { expenseScope, ledgerScope, paymentScope, projectScope } from "./scope";

/**
 * Raw, tenant-scoped aggregates that feed the finance engine (`src/lib/engines/finance-engine.ts`).
 * The DAL only collects sums; all business formulas live in the engine so they can be unit-tested.
 * Decimal values are returned as Prisma.Decimal (never converted to JS numbers).
 */
export interface ProjectFinanceInputs {
  projectId: string;
  estimateLines: { plannedQty: Prisma.Decimal; unitCostPrice: Prisma.Decimal; unitClientPrice: Prisma.Decimal; category: CostCategory }[];
  expenseTotals: Partial<Record<ExpenseStatus, Prisma.Decimal>>;
  ledgerTotals: Partial<Record<WorkerLedgerType, Prisma.Decimal>>;
  clientPaidTotal: Prisma.Decimal | null;
}

function emptyInputs(projectId: string): ProjectFinanceInputs {
  return { projectId, estimateLines: [], expenseTotals: {}, ledgerTotals: {}, clientPaidTotal: null };
}

async function collectFinanceInputs(where: Prisma.ProjectWhereInput, ctx: Parameters<typeof expenseScope>[0]) {
  const projects = await prisma.project.findMany({ where, select: { id: true } });
  const ids = projects.map((p) => p.id);
  const byProject = new Map<string, ProjectFinanceInputs>(ids.map((id) => [id, emptyInputs(id)]));
  if (ids.length === 0) return byProject;

  const [lines, expenses, ledger, payments] = await Promise.all([
    prisma.estimateItem.findMany({
      where: { projectId: { in: ids } },
      select: { projectId: true, plannedQty: true, unitCostPrice: true, unitClientPrice: true, category: true },
    }),
    prisma.expense.groupBy({ by: ["projectId", "status"], where: { ...expenseScope(ctx), projectId: { in: ids } }, _sum: { totalAmount: true } }),
    prisma.workerLedgerEntry.groupBy({ by: ["projectId", "type"], where: { ...ledgerScope(ctx), projectId: { in: ids } }, _sum: { amount: true } }),
    prisma.clientPayment.groupBy({ by: ["projectId"], where: { ...paymentScope(ctx), projectId: { in: ids } }, _sum: { amount: true } }),
  ]);

  for (const { projectId, ...line } of lines) byProject.get(projectId)?.estimateLines.push(line);
  for (const row of expenses) {
    const target = byProject.get(row.projectId);
    if (target && row._sum.totalAmount) target.expenseTotals[row.status] = row._sum.totalAmount;
  }
  for (const row of ledger) {
    const target = byProject.get(row.projectId);
    if (target && row._sum.amount) target.ledgerTotals[row.type] = row._sum.amount;
  }
  for (const row of payments) {
    const target = byProject.get(row.projectId);
    if (target) target.clientPaidTotal = row._sum.amount;
  }
  return byProject;
}

export async function getProjectFinanceInputs(projectId: string): Promise<ProjectFinanceInputs> {
  const ctx = await getScopeWith("finance:view");
  const map = await collectFinanceInputs({ id: projectId, ...projectScope(ctx) }, ctx);
  const inputs = map.get(projectId);
  if (!inputs) throw new NotFoundError("Project");
  return inputs;
}

/** Finance inputs for every project in scope (default: ACTIVE ones) — dashboard & projects list. */
export async function getPortfolioFinanceInputs(params: { status?: ProjectStatus[] } = {}) {
  const ctx = await getScopeWith("finance:view");
  const status = params.status ?? ["ACTIVE"];
  return collectFinanceInputs({ ...projectScope(ctx), status: { in: status } }, ctx);
}

/** Approved spend by cost category (donut chart). Worker ledger payouts are reported as LABOR. */
export async function getApprovedCostByCategory(params: { projectId?: string } = {}) {
  const ctx = await getScopeWith("finance:view");
  const [expenses, ledger] = await Promise.all([
    prisma.expense.groupBy({
      by: ["category"],
      where: { ...expenseScope(ctx), projectId: params.projectId, status: "APPROVED" },
      _sum: { totalAmount: true },
    }),
    prisma.workerLedgerEntry.aggregate({
      where: { ...ledgerScope(ctx), projectId: params.projectId, type: { in: ["ADVANCE", "PAYOUT"] } },
      _sum: { amount: true },
    }),
  ]);
  return {
    expenses: expenses.map((e) => ({ category: e.category, total: e._sum.totalAmount })),
    workerCashOut: ledger._sum.amount,
  };
}

/** Approved cash-out per month for the cashflow chart (expenses + worker advances/payouts) and client inflow. */
export async function getMonthlyCashflowRows(params: { since: Date; projectId?: string }) {
  const ctx = await getScopeWith("finance:view");
  const [expenses, ledger, payments] = await Promise.all([
    prisma.expense.findMany({
      where: { ...expenseScope(ctx), projectId: params.projectId, status: "APPROVED", expenseDate: { gte: params.since } },
      select: { expenseDate: true, totalAmount: true },
    }),
    prisma.workerLedgerEntry.findMany({
      where: { ...ledgerScope(ctx), projectId: params.projectId, type: { in: ["ADVANCE", "PAYOUT"] }, entryDate: { gte: params.since } },
      select: { entryDate: true, amount: true },
    }),
    prisma.clientPayment.findMany({
      where: { ...paymentScope(ctx), projectId: params.projectId, paidAt: { gte: params.since } },
      select: { paidAt: true, amount: true },
    }),
  ]);
  return {
    outflows: [
      ...expenses.map((e) => ({ date: e.expenseDate, amount: e.totalAmount })),
      ...ledger.map((l) => ({ date: l.entryDate, amount: l.amount })),
    ],
    inflows: payments.map((p) => ({ date: p.paidAt, amount: p.amount })),
  };
}

/** Approved quantity and amount per estimate line (line-level plan-vs-fact on the Smeta tab). */
export async function getApprovedSpendByEstimateItem(projectId: string) {
  const ctx = await getScopeWith("finance:view");
  const rows = await prisma.expense.groupBy({
    by: ["estimateItemId"],
    where: { ...expenseScope(ctx), projectId, status: "APPROVED", estimateItemId: { not: null } },
    _sum: { quantity: true, totalAmount: true },
  });
  const map = new Map<string, { quantity: Prisma.Decimal | null; amount: Prisma.Decimal | null }>();
  for (const r of rows) if (r.estimateItemId) map.set(r.estimateItemId, { quantity: r._sum.quantity, amount: r._sum.totalAmount });
  return map;
}
