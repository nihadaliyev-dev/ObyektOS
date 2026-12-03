/**
 * Decimal-safe money & quantity helpers.
 *
 * Rules:
 *  - Never do arithmetic on money with native JS numbers.
 *  - Monetary values are rounded to 2 decimals (qəpik) with ROUND_HALF_UP.
 *  - Accepts decimal.js values, Prisma.Decimal (any object with a decimal toString()),
 *    numeric strings and finite numbers (e.g. validated AI JSON output).
 *
 * This module has no server-only imports, so it is safe to use in Client Components.
 */
import DecimalBase from "decimal.js";

export const Decimal = DecimalBase.clone({
  precision: 40,
  rounding: DecimalBase.ROUND_HALF_UP,
  toExpNeg: -30,
  toExpPos: 40,
});
export type Decimal = InstanceType<typeof Decimal>;

/** Anything that represents a decimal number. Prisma.Decimal satisfies `{ toString(): string }`. */
export type DecimalLike = Decimal | DecimalBase | string | number | { toString(): string };

const ZERO = new Decimal(0);
const HUNDRED = new Decimal(100);

export function toDecimal(value: DecimalLike | null | undefined): Decimal {
  if (value === null || value === undefined) return ZERO;
  if (value instanceof Decimal) return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError(`Non-finite number cannot be used as money: ${value}`);
    return new Decimal(value);
  }
  const str = typeof value === "string" ? value.trim() : value.toString();
  if (str === "") return ZERO;
  try {
    return new Decimal(str);
  } catch {
    throw new RangeError(`Invalid decimal value: "${str}"`);
  }
}

/** Round to 2 decimals (qəpik precision). */
export function roundMoney(value: DecimalLike): Decimal {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Round a quantity to 3 decimals (matches Decimal(12, 3) columns). */
export function roundQty(value: DecimalLike): Decimal {
  return toDecimal(value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

export function add(...values: DecimalLike[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(toDecimal(v)), ZERO);
}

export function sub(a: DecimalLike, b: DecimalLike): Decimal {
  return toDecimal(a).minus(toDecimal(b));
}

export function mul(a: DecimalLike, b: DecimalLike): Decimal {
  return toDecimal(a).times(toDecimal(b));
}

/** Division that returns `fallback` (default 0) instead of throwing/Infinity when the divisor is 0. */
export function safeDiv(a: DecimalLike, b: DecimalLike, fallback: DecimalLike = 0): Decimal {
  const divisor = toDecimal(b);
  if (divisor.isZero()) return toDecimal(fallback);
  return toDecimal(a).dividedBy(divisor);
}

export function sum<T>(items: readonly T[], pick: (item: T) => DecimalLike | null | undefined): Decimal {
  return items.reduce<Decimal>((acc, item) => acc.plus(toDecimal(pick(item))), ZERO);
}

/** qty × unitPrice, rounded to qəpik. */
export function lineTotal(qty: DecimalLike, unitPrice: DecimalLike): Decimal {
  return roundMoney(mul(qty, unitPrice));
}

/** (part / whole) × 100, or null when whole is 0 (percentage undefined). */
export function percentOf(part: DecimalLike, whole: DecimalLike): Decimal | null {
  const w = toDecimal(whole);
  if (w.isZero()) return null;
  return toDecimal(part).dividedBy(w).times(HUNDRED);
}

/** Relative change from `base` to `value` in percent, or null when base is 0. */
export function percentChange(value: DecimalLike, base: DecimalLike): Decimal | null {
  const b = toDecimal(base);
  if (b.isZero()) return null;
  return toDecimal(value).minus(b).dividedBy(b).times(HUNDRED);
}

export function maxDecimal(...values: DecimalLike[]): Decimal {
  if (values.length === 0) return ZERO;
  return Decimal.max(...values.map(toDecimal));
}

export function minDecimal(...values: DecimalLike[]): Decimal {
  if (values.length === 0) return ZERO;
  return Decimal.min(...values.map(toDecimal));
}

/** Convert AZN to integer qəpik (1 ₼ = 100 qəpik). Throws if the result exceeds safe integer range. */
export function toQepik(value: DecimalLike): number {
  const q = roundMoney(value).times(100);
  const n = q.toNumber();
  if (!Number.isSafeInteger(n)) throw new RangeError(`Amount out of safe qəpik range: ${q.toString()}`);
  return n;
}

export function fromQepik(qepik: number): Decimal {
  if (!Number.isInteger(qepik)) throw new RangeError(`qəpik must be an integer: ${qepik}`);
  return new Decimal(qepik).dividedBy(100);
}

/** Fixed 2-decimal string for persisting to a Decimal(14, 2) column via Prisma. */
export function toMoneyString(value: DecimalLike): string {
  return roundMoney(value).toFixed(2);
}

/** Fixed 3-decimal string for persisting to a Decimal(12, 3) column via Prisma. */
export function toQtyString(value: DecimalLike): string {
  return roundQty(value).toFixed(3);
}

const NBSP = " ";

function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** Plain number with space thousands separator and fixed decimals, e.g. "14 520.00". */
export function formatNumber(value: DecimalLike, decimals = 2): string {
  const d = toDecimal(value).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const negative = d.isNegative() && !d.isZero();
  const [intPart = "0", fracPart] = d.abs().toFixed(decimals).split(".");
  const body = fracPart !== undefined ? `${groupThousands(intPart)}.${fracPart}` : groupThousands(intPart);
  return negative ? `-${body}` : body;
}

/** AZN amount, e.g. "14 520.00 ₼". The ₼ sign is joined with a non-breaking space. */
export function formatAzn(value: DecimalLike): string {
  return `${formatNumber(value, 2)}${NBSP}₼`;
}

/** Percentage with given decimals, e.g. "12.5%". Returns "—" for null (undefined percentage). */
export function formatPct(value: DecimalLike | null, decimals = 1): string {
  if (value === null) return "—";
  return `${formatNumber(value, decimals)}%`;
}

/** Quantity without trailing zeros, e.g. "12.5", "40", "0.375". */
export function formatQty(value: DecimalLike): string {
  const d = roundQty(value);
  const negative = d.isNegative() && !d.isZero();
  const [intPart = "0", fracPart] = d.abs().toFixed(3).split(".");
  const trimmedFrac = (fracPart ?? "").replace(/0+$/, "");
  const body = trimmedFrac ? `${groupThousands(intPart)}.${trimmedFrac}` : groupThousands(intPart);
  return negative ? `-${body}` : body;
}
