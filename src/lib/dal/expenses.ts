import "server-only";
import { randomUUID } from "node:crypto";
import type { ExpenseSource, Prisma } from "@prisma/client";
import { DUPLICATE_WINDOW_MS, evaluateAnomalies, type AnomalyResult, type ExpenseDraft } from "@/lib/engines/anomaly-engine";
import type { AuthContext } from "@/lib/auth";
import { can } from "@/lib/auth/permissions";
import { lineTotal, toMoneyString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import type { ExpenseFilter, ExpenseInput, ExpenseUpdateInput } from "@/lib/validation/domain";
import { writeAudit } from "./audit";
import { getScope, getScopeWith } from "./context";
import { ForbiddenError, InvalidStateError, NotFoundError } from "./errors";
import { expenseScope, projectScope } from "./scope";

const TELEGRAM_SOURCES: ExpenseSource[] = ["TELEGRAM_PHOTO", "TELEGRAM_VOICE", "TELEGRAM_TEXT"];

const expenseListInclude = {
  project: { select: { id: true, name: true, code: true } },
  estimateItem: { select: { id: true, name: true, unit: true, unitCostPrice: true, plannedQty: true } },
  submittedBy: { select: { id: true, fullName: true } },
  approvedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.ExpenseInclude;

function filterWhere(ctx: AuthContext, filter: ExpenseFilter): Prisma.ExpenseWhereInput {
  return {
    ...expenseScope(ctx),
    projectId: filter.projectId,
    status: filter.status,
    source: filter.source === "TELEGRAM" ? { in: TELEGRAM_SOURCES } : filter.source === "WEB" ? "WEB" : undefined,
    isAnomaly: filter.anomaliesOnly ? true : undefined,
  };
}

export async function listExpenses(filter: ExpenseFilter = {}) {
  const ctx = await getScope();
  return prisma.expense.findMany({
    where: filterWhere(ctx, filter),
    orderBy: { expenseDate: "desc" },
    take: filter.take ?? 200,
    include: expenseListInclude,
  });
}

/** Approval queue: pending items, anomalies first (CRITICAL before WARNING), newest first. */
export async function listPendingExpenses(params: { projectId?: string; take?: number } = {}) {
  const ctx = await getScopeWith("expense:approve");
  const rows = await prisma.expense.findMany({
    where: { ...expenseScope(ctx), projectId: params.projectId, status: "PENDING_APPROVAL" },
    orderBy: [{ isAnomaly: "desc" }, { createdAt: "desc" }],
    take: params.take ?? 100,
    include: expenseListInclude,
  });
  const rank = (s: string | null) => (s === "CRITICAL" ? 0 : s === "WARNING" ? 1 : 2);
  return rows.sort((a, b) => rank(a.anomalySeverity) - rank(b.anomalySeverity));
}

export async function countPendingExpenses() {
  const ctx = await getScope();
  const [pending, anomalies] = await Promise.all([
    prisma.expense.count({ where: { ...expenseScope(ctx), status: "PENDING_APPROVAL" } }),
    prisma.expense.count({ where: { ...expenseScope(ctx), status: "PENDING_APPROVAL", isAnomaly: true } }),
  ]);
  return { pending, anomalies };
}

export async function getExpense(expenseId: string) {
  const ctx = await getScope();
  const expense = await prisma.expense.findFirst({ where: { id: expenseId, ...expenseScope(ctx) }, include: expenseListInclude });
  if (!expense) throw new NotFoundError("Expense");
  return expense;
}

export async function listBatch(batchId: string) {
  const ctx = await getScope();
  return prisma.expense.findMany({ where: { batchId, ...expenseScope(ctx) }, orderBy: { createdAt: "asc" }, include: expenseListInclude });
}

async function assertEstimateItemInProject(tx: Prisma.TransactionClient, projectId: string, estimateItemId: string | null) {
  if (!estimateItemId) return;
  const item = await tx.estimateItem.findFirst({ where: { id: estimateItemId, projectId }, select: { id: true } });
  if (!item) throw new InvalidStateError("Estimate item not in project", "Seçilmiş smeta sətri bu obyektə aid deyil.");
}

/**
 * Gathers DB context for the anomaly engine and evaluates a draft expense.
 * Runs inside the same transaction as the write so the stored flags match the saved row.
 */
async function runAnomalyEngine(
  tx: Prisma.TransactionClient,
  organizationId: string,
  projectId: string,
  draft: ExpenseDraft,
): Promise<AnomalyResult> {
  // Serialize expense writes per project until this transaction commits: without it, two
  // simultaneous submissions of the same receipt would each miss the other in the duplicate check.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`expense:${projectId}`}, 0))`;
  const excludeSelf = draft.id ? { id: { not: draft.id } } : {};
  const windowStart = new Date(draft.expenseDate.getTime() - DUPLICATE_WINDOW_MS);
  const windowEnd = new Date(draft.expenseDate.getTime() + DUPLICATE_WINDOW_MS);

  const [org, estimateItem, otherQty, recentExpenses] = await Promise.all([
    tx.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { priceAnomalyPct: true, qtyAnomalyPct: true, unbudgetedLimitAzn: true },
    }),
    draft.estimateItemId
      ? tx.estimateItem.findFirst({ where: { id: draft.estimateItemId, projectId }, select: { plannedQty: true, unitCostPrice: true, unit: true } })
      : Promise.resolve(null),
    draft.estimateItemId
      ? tx.expense.aggregate({
          where: { projectId, estimateItemId: draft.estimateItemId, status: { in: ["APPROVED", "PENDING_APPROVAL"] }, ...excludeSelf },
          _sum: { quantity: true },
        })
      : Promise.resolve(null),
    tx.expense.findMany({
      where: { projectId, status: { not: "REJECTED" }, expenseDate: { gte: windowStart, lte: windowEnd }, ...excludeSelf },
      select: { id: true, batchId: true, itemName: true, vendorName: true, totalAmount: true, expenseDate: true },
      take: 200,
    }),
  ]);

  return evaluateAnomalies({
    expense: draft,
    estimateItem,
    thresholds: org,
    otherQtyOnEstimateItem: otherQty?._sum.quantity ?? 0,
    recentExpenses,
  });
}

function anomalyColumns(result: AnomalyResult) {
  return {
    isAnomaly: result.isAnomaly,
    anomalySeverity: result.severity,
    anomalyReasons: result.reasons as unknown as Prisma.InputJsonValue,
  };
}

export interface ExpenseCreateExtras {
  source?: ExpenseSource;
  batchId?: string | null;
  receiptImageUrl?: string | null;
  rawTranscript?: string | null;
  aiConfidence?: string | null;
  /** Use a document total (e.g. from a receipt) instead of qty × unitPrice. */
  totalAmountOverride?: string | null;
}

type CreatedExpense = { id: string; projectId: string; batchId: string | null; anomalies: AnomalyResult };

async function loadOpenProject(tx: Prisma.TransactionClient, ctx: AuthContext, projectId: string) {
  const project = await tx.project.findFirst({ where: { id: projectId, ...projectScope(ctx) }, select: { id: true, status: true } });
  if (!project) throw new NotFoundError("Project");
  if (project.status === "CANCELLED" || project.status === "COMPLETED") {
    throw new InvalidStateError("Project closed", "Bağlanmış obyektə xərc əlavə etmək olmaz.");
  }
  return project;
}

/** Inserts one PENDING_APPROVAL expense inside `tx`; the project must already be checked. */
async function insertExpense(tx: Prisma.TransactionClient, ctx: AuthContext, projectId: string, input: ExpenseInput, extras: ExpenseCreateExtras): Promise<CreatedExpense> {
  await assertEstimateItemInProject(tx, projectId, input.estimateItemId);
  const totalAmount = extras.totalAmountOverride ?? toMoneyString(lineTotal(input.quantity, input.unitPrice));
  const expenseDate = input.expenseDate ?? new Date();
  const anomalies = await runAnomalyEngine(tx, ctx.organizationId, projectId, {
    batchId: extras.batchId ?? null,
    estimateItemId: input.estimateItemId,
    itemName: input.itemName,
    vendorName: input.vendorName,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    totalAmount,
    aiConfidence: extras.aiConfidence ?? null,
    expenseDate,
  });
  const expense = await tx.expense.create({
    data: {
      organizationId: ctx.organizationId,
      projectId,
      estimateItemId: input.estimateItemId,
      submittedById: ctx.userId,
      status: "PENDING_APPROVAL",
      source: extras.source ?? "WEB",
      batchId: extras.batchId ?? null,
      category: input.category,
      itemName: input.itemName,
      quantity: input.quantity,
      unit: input.unit,
      unitPrice: input.unitPrice,
      totalAmount,
      vendorName: input.vendorName,
      receiptImageUrl: extras.receiptImageUrl ?? null,
      rawTranscript: extras.rawTranscript ?? null,
      aiConfidence: extras.aiConfidence ?? null,
      expenseDate,
      ...anomalyColumns(anomalies),
    },
    select: { id: true, projectId: true, batchId: true },
  });
  await writeAudit(tx, ctx, "EXPENSE_CREATED", "Expense", expense.id, {
    projectId,
    totalAmount,
    source: extras.source ?? "WEB",
    anomalies: anomalies.reasons.map((r) => r.code),
  });
  return { ...expense, anomalies };
}

/**
 * Pre-flight for paid work (AI analysis): the caller may submit expenses to this project and it is
 * still open. Saves an AI call that would fail at insert time anyway.
 */
export async function assertCanSubmitExpense(projectId: string): Promise<void> {
  const ctx = await getScopeWith("expense:create");
  await loadOpenProject(prisma, ctx, projectId);
}

/**
 * Creates a PENDING_APPROVAL expense. Total is computed server-side from quantity × unit price
 * unless a validated document total is supplied (AI pipeline).
 */
export async function createExpense(input: ExpenseInput, extras: ExpenseCreateExtras = {}) {
  const ctx = await getScopeWith("expense:create");
  return prisma.$transaction(async (tx) => {
    const project = await loadOpenProject(tx, ctx, input.projectId);
    return insertExpense(tx, ctx, project.id, input, extras);
  });
}

export interface BatchLine {
  input: Omit<ExpenseInput, "projectId">;
  aiConfidence: string | null;
  totalAmountOverride: string | null;
}

/**
 * All line items of one receipt / voice note, saved atomically under one `batchId` so they are
 * approved or rejected together. Lines of the same batch never flag each other as duplicates.
 */
export async function createExpenseBatch(
  projectId: string,
  lines: readonly BatchLine[],
  shared: Pick<ExpenseCreateExtras, "source" | "receiptImageUrl" | "rawTranscript">,
) {
  const ctx = await getScopeWith("expense:create");
  if (lines.length === 0) throw new InvalidStateError("Empty batch", "Saxlanılacaq xərc sətri yoxdur.");
  const batchId = randomUUID();
  return prisma.$transaction(async (tx) => {
    const project = await loadOpenProject(tx, ctx, projectId);
    const created: CreatedExpense[] = [];
    for (const line of lines) {
      created.push(
        await insertExpense(tx, ctx, project.id, { ...line.input, projectId: project.id }, {
          ...shared,
          batchId,
          aiConfidence: line.aiConfidence,
          totalAmountOverride: line.totalAmountOverride,
        }),
      );
    }
    return { batchId, projectId: project.id, expenses: created };
  });
}

/**
 * Edits a pending expense. Approvers may edit any pending expense in scope;
 * other roles only their own submissions.
 */
export async function updateExpense(expenseId: string, input: ExpenseUpdateInput) {
  const ctx = await getScopeWith("expense:create");
  return prisma.$transaction(async (tx) => {
    const existing = await tx.expense.findFirst({
      where: { id: expenseId, ...expenseScope(ctx) },
      select: { id: true, projectId: true, status: true, submittedById: true, batchId: true, expenseDate: true },
    });
    if (!existing) throw new NotFoundError("Expense");
    if (existing.status !== "PENDING_APPROVAL") {
      throw new InvalidStateError("Expense not pending", "Yalnız təsdiq gözləyən xərcləri dəyişmək olar.");
    }
    if (!can(ctx.role, "expense:approve") && existing.submittedById !== ctx.userId) throw new ForbiddenError("expense:edit-others");
    await assertEstimateItemInProject(tx, existing.projectId, input.estimateItemId);

    const totalAmount = toMoneyString(lineTotal(input.quantity, input.unitPrice));
    const expenseDate = input.expenseDate ?? existing.expenseDate;
    // A person has now checked the numbers, so the low-AI-confidence rule no longer applies.
    const anomalies = await runAnomalyEngine(tx, ctx.organizationId, existing.projectId, {
      id: existing.id,
      batchId: existing.batchId,
      estimateItemId: input.estimateItemId,
      itemName: input.itemName,
      vendorName: input.vendorName,
      quantity: input.quantity,
      unitPrice: input.unitPrice,
      totalAmount,
      aiConfidence: null,
      expenseDate,
    });
    await tx.expense.update({
      where: { id: existing.id },
      data: { ...input, expenseDate, totalAmount, ...anomalyColumns(anomalies) },
    });
    await writeAudit(tx, ctx, "EXPENSE_UPDATED", "Expense", existing.id, { totalAmount, anomalies: anomalies.reasons.map((r) => r.code) });
    return { id: existing.id, projectId: existing.projectId, anomalies };
  });
}

export async function linkExpenseToEstimate(expenseId: string, estimateItemId: string | null) {
  const ctx = await getScopeWith("expense:approve");
  return prisma.$transaction(async (tx) => {
    const existing = await tx.expense.findFirst({
      where: { id: expenseId, ...expenseScope(ctx) },
      select: {
        id: true,
        projectId: true,
        status: true,
        batchId: true,
        itemName: true,
        vendorName: true,
        quantity: true,
        unitPrice: true,
        totalAmount: true,
        aiConfidence: true,
        expenseDate: true,
      },
    });
    if (!existing) throw new NotFoundError("Expense");
    await assertEstimateItemInProject(tx, existing.projectId, estimateItemId);
    // Re-evaluate only while pending: an approved expense keeps the flags it was approved with.
    const anomalies =
      existing.status === "PENDING_APPROVAL"
        ? await runAnomalyEngine(tx, ctx.organizationId, existing.projectId, { ...existing, estimateItemId })
        : null;
    await tx.expense.update({
      where: { id: existing.id },
      data: { estimateItemId, ...(anomalies ? anomalyColumns(anomalies) : {}) },
    });
    await writeAudit(tx, ctx, "EXPENSE_UPDATED", "Expense", existing.id, { estimateItemId });
    return { id: existing.id, projectId: existing.projectId, anomalies };
  });
}

const decidedSelect = {
  id: true,
  projectId: true,
  batchId: true,
  submittedById: true,
  itemName: true,
  totalAmount: true,
  isAnomaly: true,
  anomalySeverity: true,
  project: { select: { name: true } },
} satisfies Prisma.ExpenseSelect;

/** What was decided, for notifying submitters (Telegram) after the transaction commits. */
export interface DecidedExpense {
  id: string;
  projectId: string;
  projectName: string;
  batchId: string | null;
  submittedById: string;
  itemName: string;
  totalAmount: string;
}

export interface DecisionResult {
  count: number;
  projectIds: string[];
  decided: DecidedExpense[];
}

const toDecided = (t: Prisma.ExpenseGetPayload<{ select: typeof decidedSelect }>): DecidedExpense => ({
  id: t.id,
  projectId: t.projectId,
  projectName: t.project.name,
  batchId: t.batchId,
  submittedById: t.submittedById,
  itemName: t.itemName,
  totalAmount: t.totalAmount.toFixed(2),
});

/**
 * Approves pending expenses matching `where` (already tenant-scoped).
 * Uses a status-guarded updateMany so two approvers racing cannot double-process a row.
 */
async function approveWhere(ctx: AuthContext, where: Prisma.ExpenseWhereInput): Promise<DecisionResult> {
  return prisma.$transaction(async (tx) => {
    const targets = await tx.expense.findMany({ where: { ...where, status: "PENDING_APPROVAL" }, select: decidedSelect });
    if (targets.length === 0) throw new InvalidStateError("Nothing to approve", "Təsdiq gözləyən xərc tapılmadı.");
    const now = new Date();
    const { count } = await tx.expense.updateMany({
      where: { id: { in: targets.map((t) => t.id) }, status: "PENDING_APPROVAL" },
      data: { status: "APPROVED", approvedById: ctx.userId, approvedAt: now, rejectionReason: null },
    });
    if (count !== targets.length) {
      throw new InvalidStateError("Concurrent modification", "Xərc artıq başqa istifadəçi tərəfindən emal edilib. Səhifəni yeniləyin.");
    }
    for (const t of targets) {
      await writeAudit(tx, ctx, "EXPENSE_APPROVED", "Expense", t.id, { projectId: t.projectId, totalAmount: t.totalAmount.toString() });
      if (t.isAnomaly) {
        await writeAudit(tx, ctx, "ANOMALY_OVERRIDDEN", "Expense", t.id, { severity: t.anomalySeverity });
      }
    }
    return { count, projectIds: [...new Set(targets.map((t) => t.projectId))], decided: targets.map(toDecided) };
  });
}

async function rejectWhere(ctx: AuthContext, where: Prisma.ExpenseWhereInput, reason: string): Promise<DecisionResult> {
  return prisma.$transaction(async (tx) => {
    const targets = await tx.expense.findMany({ where: { ...where, status: "PENDING_APPROVAL" }, select: decidedSelect });
    if (targets.length === 0) throw new InvalidStateError("Nothing to reject", "Təsdiq gözləyən xərc tapılmadı.");
    const { count } = await tx.expense.updateMany({
      where: { id: { in: targets.map((t) => t.id) }, status: "PENDING_APPROVAL" },
      data: { status: "REJECTED", approvedById: ctx.userId, approvedAt: null, rejectionReason: reason },
    });
    if (count !== targets.length) {
      throw new InvalidStateError("Concurrent modification", "Xərc artıq başqa istifadəçi tərəfindən emal edilib. Səhifəni yeniləyin.");
    }
    for (const t of targets) await writeAudit(tx, ctx, "EXPENSE_REJECTED", "Expense", t.id, { projectId: t.projectId, reason });
    return { count, projectIds: [...new Set(targets.map((t) => t.projectId))], decided: targets.map(toDecided) };
  });
}

export async function approveExpense(expenseId: string) {
  const ctx = await getScopeWith("expense:approve");
  return approveWhere(ctx, { id: expenseId, ...expenseScope(ctx) });
}

export async function rejectExpense(expenseId: string, reason: string) {
  const ctx = await getScopeWith("expense:approve");
  return rejectWhere(ctx, { id: expenseId, ...expenseScope(ctx) }, reason);
}

/** All pending line items extracted from one receipt (Telegram inline buttons). */
export async function approveBatch(batchId: string) {
  const ctx = await getScopeWith("expense:approve");
  return approveWhere(ctx, { batchId, ...expenseScope(ctx) });
}

export async function rejectBatch(batchId: string, reason: string) {
  const ctx = await getScopeWith("expense:approve");
  return rejectWhere(ctx, { batchId, ...expenseScope(ctx) }, reason);
}
