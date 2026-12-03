import "server-only";
import type { CostCategory, ExpenseSource } from "@prisma/client";
import { getAiProvider } from "@/lib/ai/config";
import { extractExpenses, type ExtractionInput } from "@/lib/ai/extractor";
import { AiProviderError, type AiProvider } from "@/lib/ai/providers";
import { getScopeWith } from "@/lib/dal/context";
import { InvalidStateError } from "@/lib/dal/errors";
import { listEstimateItemsForLinking } from "@/lib/dal/estimates";
import { assertCanSubmitExpense, createExpenseBatch, type BatchLine } from "@/lib/dal/expenses";
import { discardStoredFiles, storeProjectFile } from "@/lib/dal/files";
import type { AnomalyReason } from "@/lib/engines/anomaly-engine";
import type { SniffedMedia } from "@/lib/media";
import { sum, toMoneyString } from "@/lib/money";
import { redactAnomalyReasons } from "@/lib/services/dto";
import { consumeRateLimit } from "@/lib/rate-limit";
import { ExpenseInputSchema } from "@/lib/validation/domain";

/**
 * One pipeline for every AI entry point (web uploader now, Telegram bot in Phase 7):
 * permission + open-project pre-flight → rate limit → AI extraction & guards → store the receipt
 * photo → save all lines atomically as one PENDING_APPROVAL batch (anomaly engine runs per line).
 */
export type IntakeInput =
  | { kind: "image"; data: Buffer; media: SniffedMedia }
  | { kind: "audio"; data: Buffer; media: SniffedMedia }
  | { kind: "text"; text: string };

export interface IntakeLineDTO {
  id: string;
  itemName: string;
  category: CostCategory;
  quantity: string;
  unit: string;
  unitPrice: string;
  totalAmount: string;
  estimateItemName: string | null;
  matchSource: "ai" | "name" | null;
  confidence: string;
  mathCorrected: boolean;
  /** Full reasons (may quote budget figures) — redact with `redactIntakeResult` for non-finance users. */
  anomalies: AnomalyReason[];
}

export interface IntakeResultDTO {
  batchId: string;
  projectId: string;
  vendorName: string | null;
  summary: string;
  sourceText: string | null;
  overallConfidence: string;
  total: string;
  lines: IntakeLineDTO[];
}

/** Paid API calls: 30 analyses per user per 10 minutes is far above real use and caps runaway costs. */
export const AI_RATE_LIMIT = { limit: 30, windowMs: 10 * 60 * 1000 } as const;

export class IntakeError extends InvalidStateError {}

/** Same result without budget figures in anomaly texts (for foremen — web dialog and Telegram). */
export function redactIntakeResult(result: IntakeResultDTO): IntakeResultDTO {
  return { ...result, lines: result.lines.map((l) => ({ ...l, anomalies: redactAnomalyReasons(l.anomalies) })) };
}

export async function intakeExpenses(
  projectId: string,
  input: IntakeInput,
  source: ExpenseSource,
  deps: { provider?: AiProvider; now?: Date } = {},
): Promise<IntakeResultDTO> {
  const ctx = await getScopeWith("expense:create");
  await assertCanSubmitExpense(projectId);
  const provider = deps.provider ?? getAiProvider();

  const quota = await consumeRateLimit(`ai-intake:${ctx.userId}`, AI_RATE_LIMIT.limit, AI_RATE_LIMIT.windowMs);
  if (!quota.allowed) {
    throw new IntakeError("AI rate limit", `Çox sayda AI sorğusu göndərildi. ${Math.ceil(quota.retryAfterSeconds / 60)} dəqiqə sonra yenidən cəhd edin.`);
  }

  const estimate = await listEstimateItemsForLinking(projectId);
  const candidates = estimate.map((i) => ({ id: i.id, name: i.name, category: i.category, unit: i.unit, unitCostPrice: toMoneyString(i.unitCostPrice) }));
  const extractionInput: ExtractionInput =
    input.kind === "image"
      ? { kind: "image", image: { data: input.data, mime: input.media.mime } }
      : input.kind === "audio"
        ? { kind: "audio", audio: { data: input.data, mime: input.media.mime, ext: input.media.ext } }
        : { kind: "text", text: input.text };

  const { extraction, sourceText } = await extractExpenses(extractionInput, candidates, provider, deps.now);

  const lines: BatchLine[] = extraction.lines.map((line) => {
    const parsed = ExpenseInputSchema.safeParse({
      projectId,
      estimateItemId: line.estimateItemId ?? "",
      category: line.category,
      itemName: line.itemName,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice,
      vendorName: extraction.vendorName ?? "",
      expenseDate: extraction.receiptDate ?? deps.now ?? new Date(),
    });
    if (!parsed.success) {
      console.error("[ai] normalized line failed expense validation", parsed.error.issues.slice(0, 3));
      throw new AiProviderError("line validation", "AI oxuduğu sətirlərdən biri yararsızdır. Xərci əl ilə daxil edin.");
    }
    const { projectId: _ignored, ...rest } = parsed.data;
    return { input: rest, aiConfidence: line.confidence, totalAmountOverride: line.totalAmount };
  });

  const receiptImageUrl = input.kind === "image" ? await storeProjectFile(projectId, "receipts", input.data, input.media) : null;
  let batch: Awaited<ReturnType<typeof createExpenseBatch>>;
  try {
    batch = await createExpenseBatch(projectId, lines, {
      source,
      receiptImageUrl,
      // Voice / text: what was said. Photo: the model's description of the receipt.
      rawTranscript: (sourceText ?? extraction.summary) || null,
    });
  } catch (error) {
    if (receiptImageUrl) await discardStoredFiles([receiptImageUrl]);
    throw error;
  }

  const names = new Map(estimate.map((i) => [i.id, i.name]));
  return {
    batchId: batch.batchId,
    projectId: batch.projectId,
    vendorName: extraction.vendorName,
    summary: extraction.summary,
    sourceText,
    overallConfidence: extraction.overallConfidence,
    total: toMoneyString(sum(extraction.lines, (l) => l.totalAmount)),
    lines: extraction.lines.map((line, i) => ({
      id: batch.expenses[i]!.id,
      itemName: line.itemName,
      category: line.category,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice,
      totalAmount: line.totalAmount,
      estimateItemName: line.estimateItemId ? (names.get(line.estimateItemId) ?? null) : null,
      matchSource: line.matchSource,
      confidence: line.confidence,
      mathCorrected: line.mathCorrected,
      anomalies: batch.expenses[i]!.anomalies.reasons,
    })),
  };
}
