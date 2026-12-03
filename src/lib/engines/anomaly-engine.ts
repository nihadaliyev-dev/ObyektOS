/**
 * Deterministic Anomaly Detection Engine — pure function, no I/O.
 *
 * Runs on every created / updated expense (web and Telegram) BEFORE it is saved.
 * The DAL gathers the context (estimate line, cumulative quantities, recent expenses,
 * organization thresholds); this module decides.
 *
 * Rules:
 *  1. PRICE_SPIKE            unitPrice > plan cost × (1 + priceAnomalyPct%)   CRITICAL if ≥ 25 %
 *  2. QTY_OVERRUN            Σ(approved + pending qty incl. this) > plan × (1 + qtyAnomalyPct%)   CRITICAL if ≥ 20 %
 *  3. DUPLICATE_RECEIPT      non-rejected expense on the same project within ±24 h, total within 2 %,
 *                            and same vendor OR item-name similarity > 0.7   CRITICAL
 *  4. UNBUDGETED_HIGH_EXPENSE not linked to the estimate and total ≥ unbudgetedLimitAzn   WARNING
 *  5. LOW_AI_CONFIDENCE      AI-extracted and confidence < 0.75   WARNING
 */
import { Decimal, type DecimalLike, formatNumber, formatQty, percentChange, toDecimal } from "@/lib/money";

export type AnomalyCode = "PRICE_SPIKE" | "QTY_OVERRUN" | "DUPLICATE_RECEIPT" | "UNBUDGETED_HIGH_EXPENSE" | "LOW_AI_CONFIDENCE";
export type AnomalySeverity = "WARNING" | "CRITICAL";

export interface AnomalyReason {
  code: AnomalyCode;
  severity: AnomalySeverity;
  messageAz: string;
  expectedValue: string | null;
  actualValue: string | null;
}

export interface AnomalyResult {
  isAnomaly: boolean;
  severity: AnomalySeverity | null;
  reasons: AnomalyReason[];
}

export interface AnomalyThresholds {
  priceAnomalyPct: DecimalLike;
  qtyAnomalyPct: DecimalLike;
  unbudgetedLimitAzn: DecimalLike;
}

export interface ExpenseDraft {
  id?: string | null;
  batchId?: string | null;
  estimateItemId: string | null;
  itemName: string;
  vendorName: string | null;
  quantity: DecimalLike;
  unitPrice: DecimalLike;
  totalAmount: DecimalLike;
  aiConfidence: DecimalLike | null;
  expenseDate: Date;
}

export interface RecentExpense {
  id: string;
  batchId?: string | null;
  itemName: string;
  vendorName: string | null;
  totalAmount: DecimalLike;
  expenseDate: Date;
}

export interface AnomalyContext {
  expense: ExpenseDraft;
  estimateItem: { plannedQty: DecimalLike; unitCostPrice: DecimalLike; unit: string } | null;
  thresholds: AnomalyThresholds;
  /** Σ quantity of APPROVED + PENDING expenses on the same estimate line, EXCLUDING this expense. */
  otherQtyOnEstimateItem: DecimalLike;
  /** Non-rejected expenses on the same project (the engine applies the ±24 h window itself). */
  recentExpenses: readonly RecentExpense[];
}

export const PRICE_CRITICAL_PCT = 25;
export const QTY_CRITICAL_PCT = 20;
export const DUPLICATE_AMOUNT_TOLERANCE = new Decimal("0.02");
export const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const NAME_SIMILARITY_THRESHOLD = 0.7;
export const LOW_CONFIDENCE_THRESHOLD = new Decimal("0.75");

/* ---------- Text similarity (Azerbaijani-aware) ---------- */

export function normalizeText(value: string): string {
  return value
    .toLocaleLowerCase("az")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function bigrams(value: string): Map<string, number> {
  const s = value.replace(/ /g, "");
  const out = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const bg = s.slice(i, i + 2);
    out.set(bg, (out.get(bg) ?? 0) + 1);
  }
  return out;
}

/** Sørensen–Dice coefficient over character bigrams, 0..1. */
export function textSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ba = bigrams(na);
  const bb = bigrams(nb);
  let sizeA = 0;
  let sizeB = 0;
  for (const n of ba.values()) sizeA += n;
  for (const n of bb.values()) sizeB += n;
  if (sizeA === 0 || sizeB === 0) return 0;
  let overlap = 0;
  for (const [bg, n] of ba) overlap += Math.min(n, bb.get(bg) ?? 0);
  return (2 * overlap) / (sizeA + sizeB);
}

function sameVendor(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  return normalizeText(a) === normalizeText(b);
}

/* ---------- Rules ---------- */

function checkPriceSpike(ctx: AnomalyContext): AnomalyReason | null {
  if (!ctx.estimateItem) return null;
  const planned = toDecimal(ctx.estimateItem.unitCostPrice);
  if (planned.lte(0)) return null;
  const actual = toDecimal(ctx.expense.unitPrice);
  const limit = planned.times(toDecimal(ctx.thresholds.priceAnomalyPct).dividedBy(100).plus(1));
  if (actual.lte(limit)) return null;
  const pct = percentChange(actual, planned) ?? new Decimal(0);
  return {
    code: "PRICE_SPIKE",
    severity: pct.gte(PRICE_CRITICAL_PCT) ? "CRITICAL" : "WARNING",
    messageAz: `Vahid qiymət smetadan ${formatNumber(pct, 1)}% bahadır (Plan: ${formatNumber(planned)} ₼, Fakt: ${formatNumber(actual)} ₼).`,
    expectedValue: planned.toFixed(2),
    actualValue: actual.toFixed(2),
  };
}

function checkQtyOverrun(ctx: AnomalyContext): AnomalyReason | null {
  if (!ctx.estimateItem) return null;
  const planned = toDecimal(ctx.estimateItem.plannedQty);
  if (planned.lte(0)) return null;
  const cumulative = toDecimal(ctx.otherQtyOnEstimateItem).plus(toDecimal(ctx.expense.quantity));
  const limit = planned.times(toDecimal(ctx.thresholds.qtyAnomalyPct).dividedBy(100).plus(1));
  if (cumulative.lte(limit)) return null;
  const pct = percentChange(cumulative, planned) ?? new Decimal(0);
  const unit = ctx.estimateItem.unit;
  return {
    code: "QTY_OVERRUN",
    severity: pct.gte(QTY_CRITICAL_PCT) ? "CRITICAL" : "WARNING",
    messageAz: `Ümumi miqdar smeta limitini ${formatNumber(pct, 1)}% aşır (Plan: ${formatQty(planned)} ${unit}, Fakt: ${formatQty(cumulative)} ${unit}).`,
    expectedValue: planned.toFixed(3),
    actualValue: cumulative.toFixed(3),
  };
}

function checkDuplicate(ctx: AnomalyContext): AnomalyReason | null {
  const total = toDecimal(ctx.expense.totalAmount);
  if (total.lte(0)) return null;
  const tolerance = total.times(DUPLICATE_AMOUNT_TOLERANCE);
  const at = ctx.expense.expenseDate.getTime();
  const match = ctx.recentExpenses.find((other) => {
    if (ctx.expense.id && other.id === ctx.expense.id) return false;
    // Line items from the same receipt photo are not duplicates of each other.
    if (ctx.expense.batchId && other.batchId === ctx.expense.batchId) return false;
    if (Math.abs(other.expenseDate.getTime() - at) > DUPLICATE_WINDOW_MS) return false;
    if (toDecimal(other.totalAmount).minus(total).abs().gt(tolerance)) return false;
    return sameVendor(ctx.expense.vendorName, other.vendorName) || textSimilarity(ctx.expense.itemName, other.itemName) > NAME_SIMILARITY_THRESHOLD;
  });
  if (!match) return null;
  return {
    code: "DUPLICATE_RECEIPT",
    severity: "CRITICAL",
    messageAz: "Son 24 saat ərzində eyni məbləğli oxşar qaimə artıq qeydə alınıb — təkrar qaimə riski.",
    expectedValue: match.id,
    actualValue: total.toFixed(2),
  };
}

function checkUnbudgeted(ctx: AnomalyContext): AnomalyReason | null {
  if (ctx.expense.estimateItemId) return null;
  const total = toDecimal(ctx.expense.totalAmount);
  const limit = toDecimal(ctx.thresholds.unbudgetedLimitAzn);
  if (total.lt(limit)) return null;
  return {
    code: "UNBUDGETED_HIGH_EXPENSE",
    severity: "WARNING",
    messageAz: `Smetada nəzərdə tutulmayan ${formatNumber(total)} ₼ məbləğində plandan kənar xərc.`,
    expectedValue: limit.toFixed(2),
    actualValue: total.toFixed(2),
  };
}

function checkLowConfidence(ctx: AnomalyContext): AnomalyReason | null {
  if (ctx.expense.aiConfidence === null || ctx.expense.aiConfidence === undefined) return null;
  const conf = toDecimal(ctx.expense.aiConfidence);
  if (conf.gte(LOW_CONFIDENCE_THRESHOLD)) return null;
  return {
    code: "LOW_AI_CONFIDENCE",
    severity: "WARNING",
    messageAz: `Qaimə/səs keyfiyyəti zəifdir (AI etibarlılığı: ${formatNumber(conf.times(100), 0)}%). Zəhmət olmasa rəqəmləri əllə yoxlayın.`,
    expectedValue: LOW_CONFIDENCE_THRESHOLD.toFixed(3),
    actualValue: conf.toFixed(3),
  };
}

const RULES = [checkPriceSpike, checkQtyOverrun, checkDuplicate, checkUnbudgeted, checkLowConfidence] as const;

export function evaluateAnomalies(ctx: AnomalyContext): AnomalyResult {
  const reasons = RULES.map((rule) => rule(ctx)).filter((r): r is AnomalyReason => r !== null);
  const severity: AnomalySeverity | null = reasons.some((r) => r.severity === "CRITICAL")
    ? "CRITICAL"
    : reasons.length > 0
      ? "WARNING"
      : null;
  return { isAnomaly: reasons.length > 0, severity, reasons };
}

/** Safely reads `Expense.anomalyReasons` JSON back into typed reasons (ignores malformed entries). */
export function parseAnomalyReasons(json: unknown): AnomalyReason[] {
  if (!Array.isArray(json)) return [];
  return json.filter(
    (r): r is AnomalyReason =>
      typeof r === "object" && r !== null && typeof (r as AnomalyReason).code === "string" && typeof (r as AnomalyReason).messageAz === "string",
  );
}
