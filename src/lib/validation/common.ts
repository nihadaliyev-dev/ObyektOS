/**
 * Shared zod building blocks. Money/quantity fields are validated as decimal STRINGS
 * (never floats) and normalized to fixed precision ready for Prisma Decimal columns.
 */
import { z } from "zod";
import { toDecimal } from "@/lib/money";

/** Accepts "1 250,50", "1250.5", 1250.5 → normalized string. Comma is treated as a decimal separator. */
function normalizeNumericInput(value: string | number): string {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  return value.replace(/[\s ₼]/g, "").replace(",", ".");
}

interface DecimalFieldOptions {
  maxDecimals: number;
  maxIntegerDigits: number;
  min?: "positive" | "nonnegative";
  label: string;
}

function decimalField({ maxDecimals, maxIntegerDigits, min, label }: DecimalFieldOptions) {
  const pattern = new RegExp(`^-?\\d{1,${maxIntegerDigits}}(\\.\\d{1,${maxDecimals}})?$`);
  return z
    .union([z.string(), z.number()])
    .transform((raw, ctx) => {
      const normalized = normalizeNumericInput(raw);
      if (!pattern.test(normalized)) {
        ctx.addIssue({
          code: "custom",
          message: `${label} düzgün rəqəm deyil (maksimum ${maxDecimals} onluq rəqəm).`,
        });
        return z.NEVER;
      }
      const d = toDecimal(normalized);
      if (min === "positive" && d.lte(0)) {
        ctx.addIssue({ code: "custom", message: `${label} sıfırdan böyük olmalıdır.` });
        return z.NEVER;
      }
      if (min === "nonnegative" && d.isNegative()) {
        ctx.addIssue({ code: "custom", message: `${label} mənfi ola bilməz.` });
        return z.NEVER;
      }
      return d.toFixed(maxDecimals);
    });
}

/** Decimal(14, 2) — AZN amount ≥ 0. */
export const zMoney = (label = "Məbləğ") => decimalField({ maxDecimals: 2, maxIntegerDigits: 12, min: "nonnegative", label });
/** Decimal(14, 2) — AZN amount > 0. */
export const zPositiveMoney = (label = "Məbləğ") => decimalField({ maxDecimals: 2, maxIntegerDigits: 12, min: "positive", label });
/** Decimal(12, 3) — quantity > 0. */
export const zQty = (label = "Miqdar") => decimalField({ maxDecimals: 3, maxIntegerDigits: 9, min: "positive", label });
/** Decimal(10, 4) — auto-estimate quantity per m² (e.g. 0.0125 kisə/m²). */
export const zMultiplier = (label = "Əmsal") => decimalField({ maxDecimals: 4, maxIntegerDigits: 6, min: "positive", label });
/** Decimal(10, 2) — area m² > 0. */
export const zArea = (label = "Sahə") => decimalField({ maxDecimals: 2, maxIntegerDigits: 8, min: "positive", label });
/** Decimal(5, 2) — percentage 0..999.99. */
export const zPercent = (label = "Faiz") => decimalField({ maxDecimals: 2, maxIntegerDigits: 3, min: "nonnegative", label });

export const zId = z.string().min(1, { error: "Identifikator tələb olunur." }).max(64);

/** Optional reference from a <select>: "" / null / undefined → null. */
export const zOptionalId = z
  .string()
  .max(64)
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));

export const zRequiredText = (label: string, max = 200) =>
  z
    .string({ error: `${label} tələb olunur.` })
    .trim()
    .min(1, { error: `${label} tələb olunur.` })
    .max(max, { error: `${label} ən çox ${max} simvol ola bilər.` });

/** Optional text: empty strings become null. */
export const zOptionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, { error: `Mətn ən çox ${max} simvol ola bilər.` })
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const zPhone = z
  .string()
  .trim()
  .regex(/^\+?[\d\s()-]{7,20}$/, { error: "Telefon nömrəsi düzgün deyil (məs. +994 50 123 45 67)." });

export const zOptionalPhone = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\+?[\d\s()-]{7,20}$/.test(v), { error: "Telefon nömrəsi düzgün deyil." });

/** Date input from <input type="date"> ("YYYY-MM-DD") or ISO string. Empty → null. */
export const zOptionalDate = z
  .union([z.string(), z.date()])
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (v === undefined || v === null || v === "") return null;
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "Tarix düzgün deyil." });
      return z.NEVER;
    }
    return d;
  });

export const zRequiredDate = z.union([z.string(), z.date()]).transform((v, ctx) => {
  const d = v instanceof Date ? v : new Date(v);
  if (v === "" || Number.isNaN(d.getTime())) {
    ctx.addIssue({ code: "custom", message: "Tarix tələb olunur." });
    return z.NEVER;
  }
  return d;
});

/** HTML checkbox: "on" / "true" / true → true. */
export const zCheckbox = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((v) => v === true || v === "on" || v === "true");

export const CostCategoryEnum = z.enum(["MATERIAL", "LABOR", "LOGISTICS", "SUBCONTRACTOR", "OTHER"], {
  error: "Kateqoriya seçin.",
});

export const UnitSchema = zRequiredText("Ölçü vahidi", 20);
