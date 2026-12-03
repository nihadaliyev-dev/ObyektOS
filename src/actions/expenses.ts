"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { approveBatch, approveExpense, createExpense, linkExpenseToEstimate, rejectBatch, rejectExpense, updateExpense, type DecisionResult } from "@/lib/dal/expenses";
import { notifyDecision } from "@/lib/services/telegram-notify";
import { can } from "@/lib/auth/permissions";
import { getScope } from "@/lib/dal/context";
import { listEstimateItemsForLinking } from "@/lib/dal/estimates";
import { toEstimateOption, type EstimateOptionDTO } from "@/lib/services/dto";
import { ExpenseInputSchema, ExpenseUpdateSchema, RejectExpenseSchema } from "@/lib/validation/domain";
import { formDataToObject, ok, toActionError, validationFail, type ActionResult, type FormState } from "./_result";

function revalidate(projectIds: string[]) {
  revalidatePath("/dashboard");
  revalidatePath("/approvals");
  revalidatePath("/projects");
  for (const id of projectIds) revalidatePath(`/projects/${id}`);
}

/** Telegram notice to the submitters once the response has been sent (never blocks or fails the decision). */
async function notifyAfter(result: DecisionResult, decision: "APPROVED" | "REJECTED", reason: string | null) {
  const ctx = await getScope();
  after(() => notifyDecision(ctx.organizationId, result.decided, decision, { userId: ctx.userId, fullName: ctx.fullName }, reason));
}

/** Estimate lines for the inspector's "link to estimate" picker (no client prices; no cost for foremen). */
export async function getEstimateOptionsAction(projectId: string): Promise<ActionResult<EstimateOptionDTO[]>> {
  try {
    const [ctx, items] = await Promise.all([getScope(), listEstimateItemsForLinking(projectId)]);
    const audience = { finance: can(ctx.role, "finance:view") };
    return ok(items.map((i) => toEstimateOption(i, audience)));
  } catch (error) {
    return toActionError(error);
  }
}

function anomalyNote(codes: number): string {
  return codes > 0 ? " Diqqət: anomaliya aşkarlandı." : "";
}

export async function createExpenseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ExpenseInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const expense = await createExpense(parsed.data);
    revalidate([expense.projectId]);
    return ok(undefined, `Xərc təsdiqə göndərildi.${anomalyNote(expense.anomalies.reasons.length)}`);
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateExpenseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const parsed = ExpenseUpdateSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const result = await updateExpense(id, parsed.data);
    revalidate([result.projectId]);
    return ok(undefined, `Xərc yeniləndi.${anomalyNote(result.anomalies.reasons.length)}`);
  } catch (error) {
    return toActionError(error);
  }
}

export async function approveExpenseAction(expenseId: string): Promise<ActionResult> {
  try {
    const result = await approveExpense(expenseId);
    revalidate(result.projectIds);
    await notifyAfter(result, "APPROVED", null);
    return ok(undefined, "Xərc təsdiqləndi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function rejectExpenseAction(expenseId: string, reason: string): Promise<ActionResult> {
  const parsed = RejectExpenseSchema.safeParse({ reason });
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const result = await rejectExpense(expenseId, parsed.data.reason);
    revalidate(result.projectIds);
    await notifyAfter(result, "REJECTED", parsed.data.reason);
    return ok(undefined, "Xərc rədd edildi.");
  } catch (error) {
    return toActionError(error);
  }
}

export async function approveBatchAction(batchId: string): Promise<ActionResult> {
  try {
    const result = await approveBatch(batchId);
    revalidate(result.projectIds);
    await notifyAfter(result, "APPROVED", null);
    return ok(undefined, `${result.count} xərc təsdiqləndi.`);
  } catch (error) {
    return toActionError(error);
  }
}

export async function rejectBatchAction(batchId: string, reason: string): Promise<ActionResult> {
  const parsed = RejectExpenseSchema.safeParse({ reason });
  if (!parsed.success) return validationFail(parsed.error);
  try {
    const result = await rejectBatch(batchId, parsed.data.reason);
    revalidate(result.projectIds);
    await notifyAfter(result, "REJECTED", parsed.data.reason);
    return ok(undefined, `${result.count} xərc rədd edildi.`);
  } catch (error) {
    return toActionError(error);
  }
}

export async function linkExpenseToEstimateAction(expenseId: string, estimateItemId: string | null): Promise<ActionResult> {
  try {
    const result = await linkExpenseToEstimate(expenseId, estimateItemId || null);
    revalidate([result.projectId]);
    return ok(undefined, estimateItemId ? "Xərc smeta sətrinə bağlandı." : "Smeta bağlantısı silindi.");
  } catch (error) {
    return toActionError(error);
  }
}
