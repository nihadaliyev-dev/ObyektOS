/**
 * Pure (DB-free) builders for the demo expense rows: approved purchase history, the three
 * intentional demo anomalies (evaluated by the real anomaly engine) and a clean pending batch.
 * Kept out of seed.ts so `seed-expenses.test.ts` can verify the demo data without a database.
 */
import type { CostCategory, ExpenseSource, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { evaluateAnomalies, type AnomalyResult, type ExpenseDraft, type RecentExpense } from "../src/lib/engines/anomaly-engine";
import { DISCRETE_UNITS } from "../src/lib/engines/estimate-generator";
import { Decimal, lineTotal, mul, roundMoney, roundQty, toDecimal, toMoneyString, toQtyString } from "../src/lib/money";
import { STAGE_NAMES, type ProjectSeed } from "./seed-data";
import type { EstimateLine } from "./seed-estimates";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Deterministic PRNG (mulberry32) so seed output is stable across runs. */
export function createSeedRandom(seed: number) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    rng,
    pick: <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)] as T,
    /** Random decimal in [min, max] built from a fixed-precision string, so no float leaks into money. */
    between: (min: number, max: number) => toDecimal((min + rng() * (max - min)).toFixed(4)),
  };
}
export type SeedRandom = ReturnType<typeof createSeedRandom>;

const VENDORS: Record<CostCategory, string[]> = {
  MATERIAL: [
    "Dərnəgül Tikinti Bazarı, Mağaza 14",
    "Bakı Tikinti Mərkəzi (Sədərək TM)",
    "Knauf Mərkəzi — Biləcəri",
    "Elektro Dünyası, Binəqədi şossesi",
    "Santexnika Evi, Nərimanov",
  ],
  LABOR: ["Usta briqadası"],
  LOGISTICS: ["Yük Taksi Bakı", "Qasım Əhmədov — daşıma"],
  SUBCONTRACTOR: ["Tavan Studio MMC", "Mebel Art Baku", "İqlim Servis MMC", "AluPro Fasad"],
  OTHER: ["Müxtəlif"],
};

export const SEED_THRESHOLDS = { priceAnomalyPct: "10.00", qtyAnomalyPct: "10.00", unbudgetedLimitAzn: "200.00" };

export interface EstimateRow {
  id: string;
  line: EstimateLine;
}

export interface ProjectExpenseArgs {
  project: ProjectSeed;
  projectIndex: number;
  organizationId: string;
  projectId: string;
  ownerId: string;
  foremanId: string;
  estimateRows: readonly EstimateRow[];
  now: Date;
  random: SeedRandom;
}

export function spentQtyFor(project: ProjectSeed, line: EstimateLine): Decimal {
  const override = line.catalogKey ? project.spentQtyOverride?.[line.catalogKey] : undefined;
  if (override !== undefined) return toDecimal(override);
  const share = project.spentShareByStage[line.stage];
  const raw = mul(line.plannedQty, share.toString());
  return DISCRETE_UNITS.has(line.unit) ? raw.floor() : roundQty(raw.toDecimalPlaces(1, Decimal.ROUND_HALF_UP));
}

/** All expense rows for one demo project. */
export function buildProjectExpenses(args: ProjectExpenseArgs): Prisma.ExpenseCreateManyInput[] {
  const history = buildApprovedHistory(args);
  const rows = [...history];
  if (args.projectIndex === 0) rows.push(...buildDemoAnomalies(args, history));
  if (args.projectIndex === 1) rows.push(...buildCleanPendingBatch(args));
  return rows;
}

/** Approved purchase history for non-labor lines. Labor is paid through the worker ledger instead. */
function buildApprovedHistory(args: ProjectExpenseArgs): Prisma.ExpenseCreateManyInput[] {
  const { project: p, organizationId, projectId, ownerId, foremanId, estimateRows, now, random } = args;
  const rows: Prisma.ExpenseCreateManyInput[] = [];
  for (const { id: estimateItemId, line } of estimateRows) {
    if (line.category === "LABOR") continue;
    const spentQty = spentQtyFor(p, line);
    if (spentQty.lte(0)) continue;

    const stageIdx = STAGE_NAMES.indexOf(line.stage);
    const parts = spentQty.gte(10) && line.plannedQty.gt(4) ? 2 : 1;
    let remaining = spentQty;
    for (let i = 0; i < parts; i++) {
      const isLast = i === parts - 1;
      let qty = isLast ? remaining : mul(spentQty, random.between(0.4, 0.6));
      qty = DISCRETE_UNITS.has(line.unit) ? qty.round() : roundQty(qty.toDecimalPlaces(1, Decimal.ROUND_HALF_UP));
      if (qty.lte(0)) continue;
      remaining = remaining.minus(qty);

      // Market price drift stays well inside the 10% anomaly threshold.
      const unitPrice = roundMoney(mul(line.unitCostPrice, random.between(0.96, 1.05)));
      const source: ExpenseSource = random.pick(["TELEGRAM_PHOTO", "TELEGRAM_PHOTO", "TELEGRAM_VOICE", "TELEGRAM_TEXT", "WEB"] as const);
      const isAi = source === "TELEGRAM_PHOTO" || source === "TELEGRAM_VOICE";
      const stageAge = p.startDaysAgo * (1 - (stageIdx + random.rng() * 0.9) / STAGE_NAMES.length);
      const date = new Date(now.getTime() - Math.max(2, Math.round(stageAge)) * DAY_MS);
      rows.push({
        organizationId,
        projectId,
        estimateItemId,
        batchId: source === "TELEGRAM_PHOTO" ? randomUUID() : null,
        submittedById: foremanId,
        approvedById: ownerId,
        status: "APPROVED",
        source,
        category: line.category,
        itemName: line.name,
        quantity: toQtyString(qty),
        unit: line.unit,
        unitPrice: toMoneyString(unitPrice),
        totalAmount: toMoneyString(lineTotal(qty, unitPrice)),
        vendorName: random.pick(VENDORS[line.category]),
        aiConfidence: isAi ? random.between(0.84, 0.98).toFixed(3) : null,
        expenseDate: date,
        approvedAt: new Date(date.getTime() + 3 * HOUR_MS),
        createdAt: date,
      });
    }
  }
  return rows;
}

/* ---------- Demo anomalies ---------- */

function qtyOnLine(rows: readonly Prisma.ExpenseCreateManyInput[], estimateItemId: string): Decimal {
  return rows
    .filter((r) => r.estimateItemId === estimateItemId && r.status !== "REJECTED")
    .reduce((acc, r) => acc.plus(toDecimal(String(r.quantity))), new Decimal(0));
}

function asRecent(row: Prisma.ExpenseCreateManyInput, id: string): RecentExpense {
  return {
    id,
    batchId: row.batchId ?? null,
    itemName: row.itemName,
    vendorName: row.vendorName ?? null,
    totalAmount: String(row.totalAmount),
    expenseDate: row.expenseDate as Date,
  };
}

function withAnomalies(row: Prisma.ExpenseCreateManyInput, result: AnomalyResult): Prisma.ExpenseCreateManyInput {
  return { ...row, isAnomaly: result.isAnomaly, anomalySeverity: result.severity, anomalyReasons: result.reasons as unknown as Prisma.InputJsonValue };
}

function evaluateRow(
  row: Prisma.ExpenseCreateManyInput,
  line: EstimateLine,
  recent: RecentExpense[],
  existing: readonly Prisma.ExpenseCreateManyInput[],
): AnomalyResult {
  const draft: ExpenseDraft = {
    batchId: row.batchId ?? null,
    estimateItemId: row.estimateItemId ?? null,
    itemName: row.itemName,
    vendorName: row.vendorName ?? null,
    quantity: String(row.quantity),
    unitPrice: String(row.unitPrice),
    totalAmount: String(row.totalAmount),
    aiConfidence: row.aiConfidence ? String(row.aiConfidence) : null,
    expenseDate: row.expenseDate as Date,
  };
  return evaluateAnomalies({
    expense: draft,
    estimateItem: { plannedQty: line.plannedQty, unitCostPrice: line.unitCostPrice, unit: line.unit },
    thresholds: SEED_THRESHOLDS,
    otherQtyOnEstimateItem: qtyOnLine(existing, row.estimateItemId ?? ""),
    recentExpenses: recent,
  });
}

function expectOnly(result: AnomalyResult, code: string): void {
  const codes = result.reasons.map((r) => r.code);
  if (codes.length !== 1 || codes[0] !== code) {
    throw new Error(`Demo anomaly mismatch: expected [${code}], engine returned [${codes.join(", ")}]`);
  }
}

function rowFor(rows: readonly EstimateRow[], key: string): EstimateRow {
  const row = rows.find((r) => r.line.catalogKey === key);
  if (!row) throw new Error(`Demo estimate line "${key}" is missing from the catalog.`);
  return row;
}

/**
 * Three intentional anomalies for the live demo on "Ağ Şəhər", evaluated by the real anomaly engine:
 *  1. PRICE_SPIKE — Norm Sement at 11.20 ₼ vs 8.50 ₼ planned (CRITICAL, +31.8%)
 *  2. QTY_OVERRUN — Alçıpan: 38 approved + 14 pending = 52 vs 45 planned (WARNING, +15.6%)
 *  3. DUPLICATE_RECEIPT — the same 480 ₼ dartma tavan invoice submitted twice within 24 h (CRITICAL)
 * Each row must trigger exactly its intended rule, otherwise seeding fails loudly.
 */
export function buildDemoAnomalies(args: ProjectExpenseArgs, history: readonly Prisma.ExpenseCreateManyInput[]): Prisma.ExpenseCreateManyInput[] {
  const { organizationId, projectId, ownerId, foremanId, estimateRows, now } = args;
  const hoursAgo = (h: number) => new Date(now.getTime() - h * HOUR_MS);
  const cement = rowFor(estimateRows, "cement");
  const drywall = rowFor(estimateRows, "drywall");
  const ceiling = rowFor(estimateRows, "ceiling");
  const out: Prisma.ExpenseCreateManyInput[] = [];

  const spike: Prisma.ExpenseCreateManyInput = {
    organizationId, projectId, estimateItemId: cement.id, batchId: randomUUID(), submittedById: foremanId,
    status: "PENDING_APPROVAL", source: "TELEGRAM_PHOTO", category: "MATERIAL",
    itemName: cement.line.name, quantity: toQtyString(6), unit: cement.line.unit, unitPrice: "11.20",
    totalAmount: toMoneyString(lineTotal(6, "11.20")), vendorName: "Dərnəgül Tikinti Bazarı, Mağaza 14",
    rawTranscript: "Norm 400 6 kisə x 11.20 = 67.20", aiConfidence: "0.910",
    expenseDate: hoursAgo(3), createdAt: hoursAgo(3),
  };
  const spikeResult = evaluateRow(spike, cement.line, [], history);
  expectOnly(spikeResult, "PRICE_SPIKE");
  out.push(withAnomalies(spike, spikeResult));

  const overrun: Prisma.ExpenseCreateManyInput = {
    organizationId, projectId, estimateItemId: drywall.id, batchId: randomUUID(), submittedById: foremanId,
    status: "PENDING_APPROVAL", source: "TELEGRAM_VOICE", category: "MATERIAL",
    itemName: drywall.line.name, quantity: toQtyString(14), unit: drywall.line.unit, unitPrice: "14.20",
    totalAmount: toMoneyString(lineTotal(14, "14.20")), vendorName: "Knauf Mərkəzi — Biləcəri",
    rawTranscript: "Alçıpandan on dörd ədəd də aldım, on dörd manat iyirmi qəpikdən, Biləcəridəki Knauf mərkəzindən.",
    aiConfidence: "0.880", expenseDate: hoursAgo(6), createdAt: hoursAgo(6),
  };
  const overrunResult = evaluateRow(overrun, drywall.line, [], history);
  expectOnly(overrunResult, "QTY_OVERRUN");
  out.push(withAnomalies(overrun, overrunResult));

  const dupCommon = {
    organizationId, projectId, estimateItemId: ceiling.id, submittedById: foremanId,
    category: "SUBCONTRACTOR" as const, itemName: "Dartma tavan quraşdırılması — yataq otağı və dəhliz",
    quantity: toQtyString(30), unit: ceiling.line.unit, unitPrice: "16.00", totalAmount: "480.00",
    vendorName: "Tavan Studio MMC", rawTranscript: "Tavan Studio — dartma tavan 30 m² x 16 = 480 AZN",
  };
  // Explicit id so the duplicate's `expectedValue` (id of the matched original) points at a real row.
  const originalId = randomUUID();
  const original: Prisma.ExpenseCreateManyInput = {
    ...dupCommon, id: originalId, batchId: randomUUID(), approvedById: ownerId, status: "APPROVED", source: "TELEGRAM_PHOTO",
    aiConfidence: "0.950", expenseDate: hoursAgo(20), approvedAt: hoursAgo(18), createdAt: hoursAgo(20),
  };
  const originalResult = evaluateRow(original, ceiling.line, [], history);
  if (originalResult.isAnomaly) throw new Error("Demo duplicate original was unexpectedly flagged.");
  out.push(withAnomalies(original, originalResult));

  const duplicate: Prisma.ExpenseCreateManyInput = {
    ...dupCommon, batchId: randomUUID(), status: "PENDING_APPROVAL", source: "TELEGRAM_PHOTO", aiConfidence: "0.940",
    expenseDate: hoursAgo(2), createdAt: hoursAgo(2),
  };
  const duplicateResult = evaluateRow(duplicate, ceiling.line, [asRecent(original, originalId)], [...history, original]);
  expectOnly(duplicateResult, "DUPLICATE_RECEIPT");
  out.push(withAnomalies(duplicate, duplicateResult));

  return out;
}

/** A clean two-line receipt waiting for approval, so the queue is not only anomalies. */
function buildCleanPendingBatch(args: ProjectExpenseArgs): Prisma.ExpenseCreateManyInput[] {
  const { organizationId, projectId, foremanId, estimateRows, now } = args;
  const at = new Date(now.getTime() - 5 * HOUR_MS);
  const batchId = randomUUID();
  const items: [EstimateRow, string, string][] = [
    [rowFor(estimateRows, "cable"), "120", "1.88"],
    [rowFor(estimateRows, "rotband"), "15", "12.90"],
  ];
  return items.map(([row, qty, price]) => ({
    organizationId,
    projectId,
    estimateItemId: row.id,
    batchId,
    submittedById: foremanId,
    status: "PENDING_APPROVAL",
    source: "TELEGRAM_PHOTO",
    category: row.line.category,
    itemName: row.line.name,
    quantity: toQtyString(qty),
    unit: row.line.unit,
    unitPrice: price,
    totalAmount: toMoneyString(lineTotal(qty, price)),
    vendorName: "Bakı Tikinti Mərkəzi (Sədərək TM)",
    rawTranscript: `${row.line.name} — ${qty} ${row.line.unit} x ${price}`,
    aiConfidence: "0.930",
    isAnomaly: false,
    anomalyReasons: [],
    expenseDate: at,
    createdAt: at,
  }));
}
