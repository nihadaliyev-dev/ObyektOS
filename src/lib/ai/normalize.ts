/**
 * Deterministic post-processing of an AI extraction — pure, no I/O, fully unit-tested.
 *
 *  - Math consistency guard (spec §6.1.5): |qty × unitPrice − total| ≤ 0.05, otherwise the
 *    document total wins, unitPrice = total / qty and confidence drops by 0.15.
 *  - Units normalized to the app's vocabulary (Azerbaijani + Russian market shorthand).
 *  - Estimate matches are only accepted for ids that were offered AND whose unit agrees
 *    (the anomaly engine compares price/qty against the estimate line, so a kq-vs-kisə match
 *    would raise false alarms). When the model gives no match, a conservative name matcher may.
 *  - Money / quantity are converted to fixed-precision strings for Decimal columns.
 */
import type { CostCategory } from "@prisma/client";
import { normalizeText } from "@/lib/engines/anomaly-engine";
import { Decimal, toDecimal } from "@/lib/money";
import type { ReceiptExtraction } from "./schemas";

export const MATH_TOLERANCE = 0.05;
export const MATH_PENALTY = 0.15;
const MAX_QUANTITY = 1_000_000;
const MAX_LINE_TOTAL = 10_000_000;

export interface MatchCandidate {
  id: string;
  name: string;
  category: CostCategory;
  unit: string;
}

export interface NormalizedLine {
  itemName: string;
  category: CostCategory;
  quantity: string; // 3 dp
  unit: string;
  unitPrice: string; // 2 dp
  totalAmount: string; // 2 dp — the document total, stored as-is
  estimateItemId: string | null;
  matchSource: "ai" | "name" | null;
  confidence: string; // 3 dp, 0..1
  mathCorrected: boolean;
}

export interface NormalizedExtraction {
  vendorName: string | null;
  receiptDate: Date | null;
  summary: string;
  overallConfidence: string;
  lines: NormalizedLine[];
}

export class ExtractionRejectedError extends Error {
  constructor(readonly messageAz: string) {
    super(messageAz);
    this.name = "ExtractionRejectedError";
  }
}

/* ---------- Units ---------- */

const UNIT_ALIASES: Record<string, string[]> = {
  kisə: ["kisə", "kise", "kisa", "meş", "meşok", "mesok", "меш", "мешок", "мешка", "мешков", "мешки", "torba", "kisəsi"],
  ədəd: ["ədəd", "eded", "ed", "əd", "dənə", "dene", "шт", "штук", "штука", "штуки", "pcs", "pc"],
  "m²": ["m²", "m2", "м2", "м²", "kv m", "kvm", "kv metr", "кв м", "квм", "кв метр", "sqm"],
  "m³": ["m³", "m3", "м3", "м³", "kub", "куб"],
  metr: ["metr", "m", "м", "метр", "метра", "метров", "pm", "п м", "пм", "pog m"],
  kq: ["kq", "kg", "кг", "kilo", "kiloqram", "килограмм"],
  ton: ["ton", "t", "т", "тонна", "тонн", "tonna"],
  gün: ["gün", "gun", "день", "дня", "дней", "дн", "smen", "smena", "смена"],
  komplekt: ["komplekt", "kompl", "komp", "компл", "комплект", "dəst", "dest", "set"],
  reys: ["reys", "рейс", "рейса", "рейсов"],
  vedrə: ["vedrə", "vedre", "ведро", "ведра", "вёдер"],
  litr: ["litr", "l", "л", "литр", "литра", "литров"],
};

const UNIT_LOOKUP = new Map<string, string>(
  Object.entries(UNIT_ALIASES).flatMap(([canonical, aliases]) => aliases.map((a) => [normalizeText(a), canonical] as const)),
);

export function normalizeUnit(raw: string): string {
  const key = normalizeText(raw);
  return UNIT_LOOKUP.get(key) ?? (raw.trim().slice(0, 20) || "ədəd");
}

/* ---------- Name matching ---------- */

const significantTokens = (value: string) => normalizeText(value).split(" ").filter((t) => t.length >= 3 && !/^\d+$/.test(t));

/** Two tokens refer to the same word if one is a prefix of the other over ≥ 4 letters (sement / sementi). */
function tokensMatch(a: string, b: string): boolean {
  const n = Math.min(a.length, b.length);
  return n >= 4 ? a.slice(0, n) === b.slice(0, n) : a === b;
}

/** Share of the extracted name's significant words found in the candidate name (0..1). */
export function nameCoverage(extracted: string, candidate: string): number {
  const want = significantTokens(extracted);
  if (want.length === 0) return 0;
  const have = significantTokens(candidate);
  const hits = want.filter((w) => have.some((h) => tokensMatch(w, h))).length;
  return hits / want.length;
}

const NAME_MATCH_THRESHOLD = 0.6;

/**
 * Conservative fallback: same category, same unit, ≥ 60 % word coverage and a unique best
 * candidate. Ambiguity returns null — an unlinked expense is safer than a wrong link.
 */
export function matchByName(line: { itemName: string; category: CostCategory; unit: string }, candidates: readonly MatchCandidate[]): string | null {
  let best: { id: string; score: number } | null = null;
  let tie = false;
  for (const c of candidates) {
    if (c.category !== line.category || normalizeUnit(c.unit) !== line.unit) continue;
    const score = nameCoverage(line.itemName, c.name);
    if (score < NAME_MATCH_THRESHOLD) continue;
    if (!best || score > best.score) {
      best = { id: c.id, score };
      tie = false;
    } else if (score === best.score) {
      tie = true;
    }
  }
  return best && !tie ? best.id : null;
}

/* ---------- Dates ---------- */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Accepts a real calendar date in YYYY-MM-DD within [now − 365 d, now + 1 d]; stored at 12:00 UTC so no time zone shifts the day. */
export function parseReceiptDate(value: string | null, now: Date): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d, 12));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  if (date.getTime() > now.getTime() + DAY_MS || date.getTime() < now.getTime() - 365 * DAY_MS) return null;
  return date;
}

/* ---------- Main ---------- */

const clamp01 = (d: Decimal) => Decimal.max(0, Decimal.min(1, d));

export function normalizeExtraction(raw: ReceiptExtraction, candidates: readonly MatchCandidate[], now = new Date()): NormalizedExtraction {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const overall = clamp01(toDecimal(raw.overallConfidence));

  const lines = raw.items.map((item): NormalizedLine => {
    const unit = normalizeUnit(item.unit);
    let quantity = toDecimal(item.quantity).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
    if (quantity.lte(0)) quantity = new Decimal("0.001");
    const total = toDecimal(item.totalAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    if (quantity.gt(MAX_QUANTITY) || total.gt(MAX_LINE_TOTAL) || total.lte(0)) {
      throw new ExtractionRejectedError("AI qeyri-real rəqəmlər oxudu. Daha aydın şəkil göndərin və ya xərci əl ilə daxil edin.");
    }

    let unitPrice = toDecimal(item.unitPrice);
    let confidence = Decimal.min(clamp01(toDecimal(item.confidence)), overall);
    const mathCorrected = quantity.times(unitPrice).minus(total).abs().gt(MATH_TOLERANCE);
    if (mathCorrected) {
      unitPrice = total.dividedBy(quantity);
      confidence = clamp01(confidence.minus(MATH_PENALTY));
    }

    const offered = item.matchedEstimateItemId ? byId.get(item.matchedEstimateItemId) : undefined;
    const aiMatch = offered && normalizeUnit(offered.unit) === unit ? offered.id : null;
    const nameMatch = aiMatch ? null : matchByName({ itemName: item.itemName, category: item.category, unit }, candidates);

    return {
      itemName: item.itemName.trim().slice(0, 200),
      category: item.category,
      quantity: quantity.toFixed(3),
      unit,
      unitPrice: unitPrice.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
      totalAmount: total.toFixed(2),
      estimateItemId: aiMatch ?? nameMatch,
      matchSource: aiMatch ? "ai" : nameMatch ? "name" : null,
      confidence: confidence.toFixed(3),
      mathCorrected,
    };
  });

  return {
    vendorName: raw.vendorName?.trim() ? raw.vendorName.trim().slice(0, 200) : null,
    receiptDate: parseReceiptDate(raw.receiptDate, now),
    summary: raw.rawSummaryAz.trim(),
    overallConfidence: overall.toFixed(3),
    lines,
  };
}
