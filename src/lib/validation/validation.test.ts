import { describe, expect, it } from "vitest";
import { LoginSchema, OnboardingSchema, RegisterSchema } from "./auth";
import { zMoney, zPositiveMoney, zQty } from "./common";
import { CatalogItemInputSchema, ClientPaymentInputSchema, ExpenseInputSchema, ProjectInputSchema, WorkerInputSchema } from "./domain";

describe("decimal field validation", () => {
  it("normalizes Azerbaijani-style input to fixed precision strings", () => {
    expect(zMoney().parse("1 250,5")).toBe("1250.50");
    expect(zMoney().parse("14 520.00 ₼")).toBe("14520.00");
    expect(zMoney().parse(8.5)).toBe("8.50");
    expect(zQty().parse("12,5")).toBe("12.500");
  });

  it("rejects too many decimals, negatives and garbage", () => {
    expect(zMoney().safeParse("1.234").success).toBe(false);
    expect(zMoney().safeParse("-5").success).toBe(false);
    expect(zMoney().safeParse("abc").success).toBe(false);
    expect(zPositiveMoney().safeParse("0").success).toBe(false);
    expect(zQty().safeParse("0").success).toBe(false);
    expect(zMoney().safeParse("1234567890123.00").success).toBe(false); // > Decimal(14,2)
  });

  it("returns Azerbaijani error messages", () => {
    const r = zPositiveMoney("Ödəniş məbləği").safeParse("0");
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("Ödəniş məbləği sıfırdan böyük olmalıdır.");
  });
});

describe("auth schemas", () => {
  it("lowercases email and requires password", () => {
    expect(LoginSchema.parse({ email: " Owner@ObyektOS.az ", password: "x" }).email).toBe("owner@obyektos.az");
    expect(LoginSchema.safeParse({ email: "owner@obyektos.az", password: "" }).success).toBe(false);
  });

  it("enforces password policy and confirmation (incl. Azerbaijani letters)", () => {
    const base = { companyName: "Test MMC", fullName: "Əli Həsənov", email: "a@b.az" };
    expect(RegisterSchema.safeParse({ ...base, password: "12345678", passwordConfirm: "12345678" }).success).toBe(false);
    expect(RegisterSchema.safeParse({ ...base, password: "şifrə1234", passwordConfirm: "başqa1234" }).success).toBe(false);
    expect(RegisterSchema.safeParse({ ...base, password: "şifrə1234", passwordConfirm: "şifrə1234" }).success).toBe(true);
  });

  it("validates VÖEN as 10 digits and allows empty optional fields", () => {
    expect(OnboardingSchema.safeParse({ voen: "123" }).success).toBe(false);
    expect(OnboardingSchema.parse({ voen: "1405829101", phone: "", address: "", bankDetails: "" })).toEqual({
      voen: "1405829101",
      phone: null,
      address: null,
      bankDetails: null,
    });
  });
});

describe("domain schemas", () => {
  it("rejects a project whose end date precedes its start date", () => {
    const r = ProjectInputSchema.safeParse({
      name: "Test", code: "OBY-1", address: "Bakı", clientName: "Müştəri", clientPhone: "+994 50 123 45 67",
      areaSqm: "100", startDate: "2026-05-10", targetEndDate: "2026-05-01",
    });
    expect(r.success).toBe(false);
  });

  it("parses an expense form with empty optional estimate link", () => {
    const r = ExpenseInputSchema.parse({
      projectId: "p1", estimateItemId: "", category: "MATERIAL", itemName: "Norm Sement 400",
      quantity: "20", unit: "kisə", unitPrice: "8,80", vendorName: "",
    });
    expect(r).toMatchObject({ estimateItemId: null, quantity: "20.000", unitPrice: "8.80", vendorName: null });
  });

  it("requires a payment date", () => {
    expect(ClientPaymentInputSchema.safeParse({ projectId: "p1", amount: "100", paidAt: "" }).success).toBe(false);
  });
});

describe("catalog & worker optional decimals", () => {
  const base = { name: "Sement", category: "MATERIAL", unit: "kisə", defaultCostPrice: "8.50", defaultClientPrice: "10.50" };

  it("accepts 4-decimal per-m² multipliers (Decimal(10,4))", () => {
    const parsed = CatalogItemInputSchema.parse({ ...base, qtyPerSqmEconomy: "0,3125" });
    expect(parsed.qtyPerSqmEconomy).toBe("0.3125");
    expect(CatalogItemInputSchema.safeParse({ ...base, qtyPerSqmEconomy: "0.31255" }).success).toBe(false);
  });

  it("treats omitted, empty and null multipliers / daily rate as null", () => {
    const parsed = CatalogItemInputSchema.parse({ ...base, qtyPerSqmStandard: "", qtyPerSqmPremium: null });
    expect([parsed.qtyPerSqmEconomy, parsed.qtyPerSqmStandard, parsed.qtyPerSqmPremium]).toEqual([null, null, null]);
    expect(WorkerInputSchema.parse({ fullName: "Ramin", specialty: "Malyar" }).dailyRate).toBeNull();
    expect(WorkerInputSchema.parse({ fullName: "Ramin", specialty: "Malyar", dailyRate: "70" }).dailyRate).toBe("70.00");
  });
});
