/**
 * Domain input schemas shared by Server Actions, Route Handlers and the DAL.
 * Output types (`z.output`) are what the DAL receives: decimals as fixed-precision strings.
 */
import { z } from "zod";
import { zNewPassword, zEmail, zVoen } from "./auth";
import {
  CostCategoryEnum,
  UnitSchema,
  zArea,
  zId,
  zMoney,
  zMultiplier,
  zOptionalDate,
  zOptionalId,
  zOptionalPhone,
  zOptionalText,
  zPercent,
  zPhone,
  zPositiveMoney,
  zQty,
  zRequiredDate,
  zRequiredText,
} from "./common";

export const PackageTypeEnum = z.enum(["ECONOMY", "STANDARD", "PREMIUM", "CUSTOM"], { error: "Paket seçin." });
export const ProjectStatusEnum = z.enum(["DRAFT", "ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"]);
export const ExpenseStatusEnum = z.enum(["PENDING_APPROVAL", "APPROVED", "REJECTED"]);
export const ExpenseSourceEnum = z.enum(["WEB", "TELEGRAM_PHOTO", "TELEGRAM_VOICE", "TELEGRAM_TEXT"]);
export const PaymentMethodEnum = z.enum(["CASH", "BANK_TRANSFER", "CARD"], { error: "Ödəniş üsulunu seçin." });
export const WorkerLedgerTypeEnum = z.enum(["ADVANCE", "WORK_COMPLETED", "PAYOUT", "DEDUCTION"], { error: "Əməliyyat növünü seçin." });
export const UserRoleEnum = z.enum(["OWNER", "ACCOUNTANT", "FOREMAN"], { error: "Rol seçin." });

/* ---------- Projects ---------- */

export const ProjectInputSchema = z
  .object({
    name: zRequiredText("Obyektin adı", 160),
    code: zRequiredText("Obyekt kodu", 40),
    address: zRequiredText("Ünvan", 300),
    clientName: zRequiredText("Müştərinin adı", 120),
    clientPhone: zPhone,
    areaSqm: zArea("Sahə (m²)"),
    packageType: PackageTypeEnum.default("STANDARD"),
    status: ProjectStatusEnum.default("ACTIVE"),
    startDate: zOptionalDate,
    targetEndDate: zOptionalDate,
    assignedForemanId: zOptionalId,
    notes: zOptionalText(2000),
  })
  .refine((v) => !v.startDate || !v.targetEndDate || v.targetEndDate >= v.startDate, {
    error: "Bitmə tarixi başlama tarixindən əvvəl ola bilməz.",
    path: ["targetEndDate"],
  });
export type ProjectInput = z.output<typeof ProjectInputSchema>;

export const StageProgressSchema = z.object({
  stageId: zId,
  progressPct: z.coerce.number().int().min(0, { error: "0–100 arası olmalıdır." }).max(100, { error: "0–100 arası olmalıdır." }),
});

/* ---------- Catalog ---------- */

/** Optional key: omitted, "" and null all mean "not used in this package". */
const zOptionalMultiplier = z.union([z.literal(""), z.null(), zMultiplier("Əmsal")]).optional().transform((v) => v || null);

export const CatalogItemInputSchema = z.object({
  name: zRequiredText("Adı", 160),
  category: CostCategoryEnum,
  unit: UnitSchema,
  defaultCostPrice: zMoney("Maya qiyməti"),
  defaultClientPrice: zMoney("Müştəri qiyməti"),
  defaultStageName: zOptionalText(60),
  qtyPerSqmEconomy: zOptionalMultiplier,
  qtyPerSqmStandard: zOptionalMultiplier,
  qtyPerSqmPremium: zOptionalMultiplier,
});
export type CatalogItemInput = z.output<typeof CatalogItemInputSchema>;

/* ---------- Estimate ---------- */

export const EstimateItemInputSchema = z.object({
  stageId: zOptionalId,
  catalogItemId: zOptionalId,
  name: zRequiredText("İş/Material adı", 200),
  category: CostCategoryEnum,
  unit: UnitSchema,
  plannedQty: zQty("Plan miqdar"),
  unitCostPrice: zMoney("Maya qiyməti"),
  unitClientPrice: zMoney("Müştəri qiyməti"),
});
export type EstimateItemInput = z.output<typeof EstimateItemInputSchema>;

/* ---------- Expenses ---------- */

export const ExpenseInputSchema = z.object({
  projectId: zId,
  estimateItemId: zOptionalId,
  category: CostCategoryEnum,
  itemName: zRequiredText("Xərcin adı", 200),
  quantity: zQty("Miqdar"),
  unit: UnitSchema,
  unitPrice: zMoney("Vahid qiyməti"),
  vendorName: zOptionalText(200),
  expenseDate: zOptionalDate,
});
export type ExpenseInput = z.output<typeof ExpenseInputSchema>;

export const ExpenseUpdateSchema = ExpenseInputSchema.omit({ projectId: true });
export type ExpenseUpdateInput = z.output<typeof ExpenseUpdateSchema>;

export const RejectExpenseSchema = z.object({
  reason: zRequiredText("İmtina səbəbi", 500),
});

export const ExpenseFilterSchema = z.object({
  projectId: zId.optional(),
  status: ExpenseStatusEnum.optional(),
  source: z.enum(["WEB", "TELEGRAM"]).optional(),
  anomaliesOnly: z.boolean().optional(),
  take: z.number().int().min(1).max(500).optional(),
});
export type ExpenseFilter = z.output<typeof ExpenseFilterSchema>;

/* ---------- Client payments ---------- */

export const ClientPaymentInputSchema = z.object({
  projectId: zId,
  amount: zPositiveMoney("Ödəniş məbləği"),
  paymentMethod: PaymentMethodEnum.default("CASH"),
  paidAt: zRequiredDate,
  referenceNo: zOptionalText(80),
  note: zOptionalText(500),
});
export type ClientPaymentInput = z.output<typeof ClientPaymentInputSchema>;

/* ---------- Workers ---------- */

export const WorkerInputSchema = z.object({
  fullName: zRequiredText("Ad və soyad", 120),
  specialty: zRequiredText("İxtisas", 60),
  phone: zOptionalPhone,
  dailyRate: z.union([z.literal(""), z.null(), zMoney("Günlük haqq")]).optional().transform((v) => v || null),
});
export type WorkerInput = z.output<typeof WorkerInputSchema>;

export const WorkerLedgerInputSchema = z.object({
  projectId: zId,
  workerId: zId,
  type: WorkerLedgerTypeEnum,
  amount: zPositiveMoney("Məbləğ"),
  description: zRequiredText("Təsvir", 300),
  entryDate: zOptionalDate,
});
export type WorkerLedgerInput = z.output<typeof WorkerLedgerInputSchema>;

/* ---------- Daily site logs ---------- */

export const SiteLogInputSchema = z.object({
  projectId: zId,
  stageId: zOptionalId,
  summary: zRequiredText("Hesabat mətni", 2000),
  photoUrls: z.array(z.string().min(1).max(1000)).max(20, { error: "Ən çox 20 şəkil." }).default([]),
  logDate: zOptionalDate,
});
export type SiteLogInput = z.output<typeof SiteLogInputSchema>;

/* ---------- Organization settings & team ---------- */

export const OrganizationProfileSchema = z.object({
  name: zRequiredText("Şirkətin adı", 120),
  voen: zVoen,
  phone: zOptionalPhone,
  address: zOptionalText(300),
  bankDetails: zOptionalText(500),
  proposalTerms: zOptionalText(1500),
  logoUrl: zOptionalText(1000),
});
export type OrganizationProfileInput = z.output<typeof OrganizationProfileSchema>;

export const AnomalyThresholdsSchema = z.object({
  priceAnomalyPct: zPercent("Qiymət həddi"),
  qtyAnomalyPct: zPercent("Miqdar həddi"),
  unbudgetedLimitAzn: zMoney("Plandan kənar xərc limiti"),
});
export type AnomalyThresholdsInput = z.output<typeof AnomalyThresholdsSchema>;

export const TeamMemberInputSchema = z.object({
  fullName: zRequiredText("Ad və soyad", 120),
  email: zEmail,
  phone: zOptionalPhone,
  role: UserRoleEnum,
  password: zNewPassword,
});
export type TeamMemberInput = z.output<typeof TeamMemberInputSchema>;
