/**
 * Plain, serializable shapes passed from Server to Client Components.
 * Prisma.Decimal and Date never cross the boundary — decimals become fixed strings, dates ISO strings.
 */
import type { CostCategory, ExpenseSource, ExpenseStatus } from "@prisma/client";
import { parseAnomalyReasons, type AnomalyReason } from "@/lib/engines/anomaly-engine";

/**
 * Who the DTO is for. Non-finance users (foremen) must never receive the internal budget:
 * planned unit cost / quantity of estimate lines, or anomaly texts that quote them. Knowing the
 * budgeted price would let a submitter pad receipts right up to the anomaly threshold.
 */
export interface DtoAudience {
  finance: boolean;
}

type DecimalLike = { toString(): string };
const money = (d: DecimalLike) => formatFixed(d, 2);
const qty = (d: DecimalLike) => formatFixed(d, 3);

function formatFixed(d: DecimalLike, places: number): string {
  // Prisma.Decimal exposes toFixed; fall back to string for plain objects.
  const maybe = d as { toFixed?: (n: number) => string };
  return typeof maybe.toFixed === "function" ? maybe.toFixed(places) : d.toString();
}

export interface ExpenseDTO {
  id: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  batchId: string | null;
  status: ExpenseStatus;
  source: ExpenseSource;
  category: CostCategory;
  itemName: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  totalAmount: string;
  vendorName: string | null;
  receiptImageUrl: string | null;
  rawTranscript: string | null;
  aiConfidence: string | null;
  isAnomaly: boolean;
  anomalySeverity: "WARNING" | "CRITICAL" | null;
  anomalyReasons: AnomalyReason[];
  rejectionReason: string | null;
  expenseDate: string;
  approvedAt: string | null;
  submittedById: string;
  submittedByName: string;
  approvedByName: string | null;
  /** unitCostPrice / plannedQty are null for non-finance audiences. */
  estimateItem: { id: string; name: string; unit: string; unitCostPrice: string | null; plannedQty: string | null } | null;
}

export interface ExpenseRow {
  id: string;
  projectId: string;
  batchId: string | null;
  status: ExpenseStatus;
  source: ExpenseSource;
  category: CostCategory;
  itemName: string;
  quantity: DecimalLike;
  unit: string;
  unitPrice: DecimalLike;
  totalAmount: DecimalLike;
  vendorName: string | null;
  receiptImageUrl: string | null;
  rawTranscript: string | null;
  aiConfidence: DecimalLike | null;
  isAnomaly: boolean;
  anomalySeverity: string | null;
  anomalyReasons: unknown;
  rejectionReason: string | null;
  expenseDate: Date;
  approvedAt: Date | null;
  project: { name: string; code: string };
  submittedBy: { id: string; fullName: string };
  approvedBy: { fullName: string } | null;
  estimateItem: { id: string; name: string; unit: string; unitCostPrice: DecimalLike; plannedQty: DecimalLike } | null;
}

const BUDGET_SAFE_MESSAGES: Partial<Record<AnomalyReason["code"], string>> = {
  PRICE_SPIKE: "Vahid qiymət smetada nəzərdə tutulandan yüksəkdir — direktor yoxlayacaq.",
  QTY_OVERRUN: "Ümumi miqdar smetada nəzərdə tutulanı aşır — direktor yoxlayacaq.",
};

/** Strips budget figures from anomaly reasons for non-finance users; severity and code stay visible. */
export function redactAnomalyReasons(reasons: AnomalyReason[]): AnomalyReason[] {
  return reasons.map((r) => {
    const safe = BUDGET_SAFE_MESSAGES[r.code];
    return safe ? { ...r, messageAz: safe, expectedValue: null, actualValue: null } : r;
  });
}

export function toExpenseDTO(e: ExpenseRow, audience: DtoAudience): ExpenseDTO {
  const reasons = parseAnomalyReasons(e.anomalyReasons);
  return {
    id: e.id,
    projectId: e.projectId,
    projectName: e.project.name,
    projectCode: e.project.code,
    batchId: e.batchId,
    status: e.status,
    source: e.source,
    category: e.category,
    itemName: e.itemName,
    quantity: qty(e.quantity),
    unit: e.unit,
    unitPrice: money(e.unitPrice),
    totalAmount: money(e.totalAmount),
    vendorName: e.vendorName,
    receiptImageUrl: e.receiptImageUrl,
    rawTranscript: e.rawTranscript,
    aiConfidence: e.aiConfidence ? formatFixed(e.aiConfidence, 3) : null,
    isAnomaly: e.isAnomaly,
    anomalySeverity: e.anomalySeverity === "CRITICAL" || e.anomalySeverity === "WARNING" ? e.anomalySeverity : null,
    anomalyReasons: audience.finance ? reasons : redactAnomalyReasons(reasons),
    rejectionReason: e.rejectionReason,
    expenseDate: e.expenseDate.toISOString(),
    approvedAt: e.approvedAt?.toISOString() ?? null,
    submittedById: e.submittedBy.id,
    submittedByName: e.submittedBy.fullName,
    approvedByName: e.approvedBy?.fullName ?? null,
    estimateItem: e.estimateItem
      ? {
          id: e.estimateItem.id,
          name: e.estimateItem.name,
          unit: e.estimateItem.unit,
          unitCostPrice: audience.finance ? money(e.estimateItem.unitCostPrice) : null,
          plannedQty: audience.finance ? qty(e.estimateItem.plannedQty) : null,
        }
      : null,
  };
}

export interface EstimateOptionDTO {
  id: string;
  name: string;
  unit: string;
  category: CostCategory;
  /** Planned unit cost — null for non-finance audiences. */
  unitCostPrice: string | null;
  stageName: string | null;
}

export function toEstimateOption(
  e: {
    id: string;
    name: string;
    unit: string;
    category: CostCategory;
    unitCostPrice: DecimalLike;
    stage: { name: string } | null;
  },
  audience: DtoAudience,
): EstimateOptionDTO {
  return {
    id: e.id,
    name: e.name,
    unit: e.unit,
    category: e.category,
    unitCostPrice: audience.finance ? money(e.unitCostPrice) : null,
    stageName: e.stage?.name ?? null,
  };
}

export const decimalString = money;
export const qtyString = qty;
