import { describe, expect, it } from "vitest";
import {
  add,
  formatAzn,
  formatPct,
  formatQty,
  fromQepik,
  lineTotal,
  maxDecimal,
  percentChange,
  percentOf,
  roundMoney,
  safeDiv,
  sum,
  toDecimal,
  toMoneyString,
  toQepik,
} from "./money";

describe("money helpers", () => {
  it("avoids floating-point drift", () => {
    expect(add(0.1, 0.2).toString()).toBe("0.3");
    expect(add("1000.10", "2000.20", "0.01").toFixed(2)).toBe("3000.31");
  });

  it("accepts Prisma-like decimal objects", () => {
    const prismaLike = { toString: () => "8.50" };
    expect(toDecimal(prismaLike).toFixed(2)).toBe("8.50");
  });

  it("rounds half up to qəpik", () => {
    expect(roundMoney("2.345").toFixed(2)).toBe("2.35");
    expect(roundMoney("2.344").toFixed(2)).toBe("2.34");
    expect(lineTotal("12.5", "13.50").toFixed(2)).toBe("168.75");
  });

  it("sums collections", () => {
    const rows = [{ a: "10.50" }, { a: null }, { a: "4.25" }];
    expect(sum(rows, (r) => r.a).toFixed(2)).toBe("14.75");
  });

  it("handles division by zero safely", () => {
    expect(safeDiv(10, 0).toString()).toBe("0");
    expect(percentOf(5, 0)).toBeNull();
    expect(percentChange(5, 0)).toBeNull();
    expect(percentOf(25, 200)?.toString()).toBe("12.5");
    expect(percentChange("11.20", "8.50")?.toFixed(2)).toBe("31.76");
  });

  it("converts to/from qəpik", () => {
    expect(toQepik("14520.555")).toBe(1452056);
    expect(fromQepik(1452056).toFixed(2)).toBe("14520.56");
    expect(() => fromQepik(1.5)).toThrow();
  });

  it("formats AZN with space thousands separator", () => {
    expect(formatAzn("14520")).toBe("14 520.00 ₼");
    expect(formatAzn("1234567.891")).toBe("1 234 567.89 ₼");
    expect(formatAzn("-480")).toBe("-480.00 ₼");
    expect(formatAzn("0")).toBe("0.00 ₼");
  });

  it("formats percentages and quantities", () => {
    expect(formatPct("12.345")).toBe("12.3%");
    expect(formatPct(null)).toBe("—");
    expect(formatQty("40.000")).toBe("40");
    expect(formatQty("12.500")).toBe("12.5");
    expect(formatQty("1250.125")).toBe("1 250.125");
  });

  it("persists fixed-precision strings", () => {
    expect(toMoneyString("9")).toBe("9.00");
    expect(maxDecimal("1", "3.5", "2").toString()).toBe("3.5");
  });

  it("rejects non-finite and invalid input", () => {
    expect(() => toDecimal(Number.NaN)).toThrow();
    expect(() => toDecimal("abc")).toThrow();
  });
});
