/** Azerbaijani UI labels for enums. Client-safe. */
import type {
  CostCategory,
  ExpenseSource,
  ExpenseStatus,
  PackageType,
  PaymentMethod,
  ProjectStatus,
  StageStatus,
  WorkerLedgerType,
} from "@prisma/client";

export const CATEGORY_LABELS: Record<CostCategory, string> = {
  MATERIAL: "Material",
  LABOR: "Usta işi",
  LOGISTICS: "Logistika",
  SUBCONTRACTOR: "Subpodrat",
  OTHER: "Digər",
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  DRAFT: "Qaralama",
  ACTIVE: "Aktiv",
  PAUSED: "Dayandırılıb",
  COMPLETED: "Tamamlanıb",
  CANCELLED: "Ləğv edilib",
};

export const PACKAGE_LABELS: Record<PackageType, string> = {
  ECONOMY: "Ekonom",
  STANDARD: "Standart",
  PREMIUM: "Premium",
  CUSTOM: "Fərdi",
};

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  NOT_STARTED: "Başlanmayıb",
  IN_PROGRESS: "Davam edir",
  COMPLETED: "Tamamlanıb",
};

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  PENDING_APPROVAL: "Gözləyir",
  APPROVED: "Təsdiqlənib",
  REJECTED: "Rədd edilib",
};

export const EXPENSE_SOURCE_LABELS: Record<ExpenseSource, string> = {
  WEB: "Web",
  TELEGRAM_PHOTO: "Telegram · şəkil",
  TELEGRAM_VOICE: "Telegram · səs",
  TELEGRAM_TEXT: "Telegram · mətn",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Nağd",
  BANK_TRANSFER: "Bank köçürməsi",
  CARD: "Kart",
};

export const LEDGER_TYPE_LABELS: Record<WorkerLedgerType, string> = {
  ADVANCE: "Avans",
  WORK_COMPLETED: "Görülən iş",
  PAYOUT: "Ödəniş",
  DEDUCTION: "Tutulma",
};

export const HEALTH_LABELS = {
  HEALTHY: "Sağlam",
  AT_RISK: "Riskli",
  LOSS: "Zərər",
} as const;

export const ANOMALY_CODE_LABELS: Record<string, string> = {
  PRICE_SPIKE: "Bahalaşma",
  QTY_OVERRUN: "Miqdar aşımı",
  DUPLICATE_RECEIPT: "Təkrar qaimə",
  UNBUDGETED_HIGH_EXPENSE: "Plandan kənar",
  LOW_AI_CONFIDENCE: "Zəif AI etibarı",
};

export const UNIT_OPTIONS = ["ədəd", "kisə", "m²", "metr", "kq", "ton", "gün", "komplekt", "reys", "vedrə", "litr"] as const;

const AZ_MONTHS = ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"];

/** "12 Mar 2026" */
export function formatDateAz(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return `${d.getDate()} ${AZ_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "12 Mar, 14:05" */
export function formatDateTimeAz(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return `${d.getDate()} ${AZ_MONTHS[d.getMonth()]}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "2026-03" → "Mar 26" */
export function formatMonthAz(key: string): string {
  const [y, m] = key.split("-");
  return `${AZ_MONTHS[Number(m) - 1] ?? m} ${y?.slice(2)}`;
}

/** Value for <input type="date">. */
export function toDateInput(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
