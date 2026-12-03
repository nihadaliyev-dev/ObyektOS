import { describe, expect, it } from "vitest";
import { expenseScope, ledgerScope, paymentScope, projectScope, viaProjectScope } from "./scope";

const owner = { organizationId: "org_a", userId: "u_owner", role: "OWNER" as const };
const accountant = { organizationId: "org_a", userId: "u_acc", role: "ACCOUNTANT" as const };
const foreman = { organizationId: "org_a", userId: "u_foreman", role: "FOREMAN" as const };

describe("tenant scope builders", () => {
  it("restricts owners and accountants to their organization only", () => {
    expect(projectScope(owner)).toEqual({ organizationId: "org_a" });
    expect(projectScope(accountant)).toEqual({ organizationId: "org_a" });
  });

  it("restricts foremen to projects assigned to them", () => {
    expect(projectScope(foreman)).toEqual({ organizationId: "org_a", assignedForemanId: "u_foreman" });
  });

  it("never yields an org-less filter for any role", () => {
    for (const s of [owner, accountant, foreman]) {
      expect(projectScope(s).organizationId).toBe("org_a");
      expect(expenseScope(s).organizationId).toBe("org_a");
      expect(paymentScope(s).organizationId).toBe("org_a");
      expect(ledgerScope(s).organizationId).toBe("org_a");
      expect(viaProjectScope(s).project.organizationId).toBe("org_a");
    }
  });

  it("checks the project relation on denormalized tables (defence in depth)", () => {
    expect(expenseScope(foreman)).toEqual({
      organizationId: "org_a",
      project: { organizationId: "org_a", assignedForemanId: "u_foreman" },
    });
    expect(paymentScope(owner)).toEqual({ organizationId: "org_a", project: { organizationId: "org_a" } });
  });

  it("isolates two tenants from each other", () => {
    const other = { organizationId: "org_b", userId: "u_b", role: "OWNER" as const };
    expect(projectScope(other)).not.toEqual(projectScope(owner));
    expect(expenseScope(other).organizationId).toBe("org_b");
  });
});
