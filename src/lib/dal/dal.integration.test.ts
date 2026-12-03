/**
 * Zero-trust DAL isolation tests against a real PostgreSQL database.
 *
 * Setup: the seeded demo tenant ("Bakı Təmir & Dizayn MMC") + a throwaway rival tenant created here.
 * Every test runs DAL functions through `runAsUser()` with a context loaded from the DB, exactly like
 * the Telegram webhook will, and asserts that nothing crosses tenant or role boundaries.
 */
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadAuthContextForUser, type AuthContext } from "@/lib/auth";
import { computeProjectFinancials } from "@/lib/engines/finance-engine";
import { getProjectFinanceInputs } from "./analytics";
import { runAsUser } from "./context";
import { ForbiddenError, NotFoundError } from "./errors";
import { approveExpense, createExpense, listExpenses, listPendingExpenses, rejectExpense } from "./expenses";
import { listClientPayments } from "./payments";
import { getProject, listProjects, updateStageProgress } from "./projects";
import { listEstimateItems, listEstimateItemsForLinking } from "./estimates";

const db = new PrismaClient();
const suffix = `${Date.now()}`;

let owner: AuthContext;
let foreman: AuthContext;
let accountant: AuthContext;
let rivalOwner: AuthContext;
let rivalForeman: AuthContext;
let agSeherId: string;
let rivalProjectId: string;
let rivalOrgId: string;

async function ctxFor(email: string): Promise<AuthContext> {
  const user = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const ctx = await loadAuthContextForUser(user.id);
  if (!ctx) throw new Error(`No auth context for ${email}`);
  return ctx;
}

const as = <T,>(ctx: AuthContext, fn: () => Promise<T>) => runAsUser(ctx, fn);

beforeAll(async () => {
  owner = await ctxFor("owner@obyektos.az");
  foreman = await ctxFor("prorab@obyektos.az");
  accountant = await ctxFor("muhasib@obyektos.az");
  agSeherId = (await db.project.findFirstOrThrow({ where: { organizationId: owner.organizationId, code: "OBY-2026-01" } })).id;

  const rival = await db.organization.create({ data: { name: `Rival MMC ${suffix}` } });
  rivalOrgId = rival.id;
  const [ro, rf] = await Promise.all([
    db.user.create({ data: { organizationId: rival.id, email: `owner-${suffix}@rival.az`, passwordHash: "x", fullName: "Rival Owner", role: "OWNER" } }),
    db.user.create({ data: { organizationId: rival.id, email: `foreman-${suffix}@rival.az`, passwordHash: "x", fullName: "Rival Foreman", role: "FOREMAN" } }),
  ]);
  const project = await db.project.create({
    data: {
      organizationId: rival.id, name: "Rival obyekt", code: "R-1", address: "Sumqayıt", clientName: "X", clientPhone: "+994500000000",
      areaSqm: "50", assignedForemanId: rf.id, clientPortalToken: `rival-${suffix}`,
    },
  });
  rivalProjectId = project.id;
  rivalOwner = (await loadAuthContextForUser(ro.id))!;
  rivalForeman = (await loadAuthContextForUser(rf.id))!;
});

afterAll(async () => {
  await db.expense.deleteMany({ where: { organizationId: rivalOrgId } });
  await db.auditLog.deleteMany({ where: { organizationId: rivalOrgId } });
  await db.organization.delete({ where: { id: rivalOrgId } });
  await db.$disconnect();
});

describe("tenant isolation", () => {
  it("each owner lists only their own organization's projects", async () => {
    const mine = await as(owner, () => listProjects());
    const theirs = await as(rivalOwner, () => listProjects());
    expect(mine.map((p) => p.code).sort()).toEqual(["OBY-2026-01", "OBY-2026-02", "OBY-2026-03"]);
    expect(theirs.map((p) => p.code)).toEqual(["R-1"]);
  });

  it("a rival cannot open, read the estimate of, or read payments of another tenant's project", async () => {
    await expect(as(rivalOwner, () => getProject(agSeherId))).rejects.toBeInstanceOf(NotFoundError);
    await expect(as(rivalOwner, () => listEstimateItems(agSeherId))).resolves.toEqual([]);
    await expect(as(rivalOwner, () => listClientPayments(agSeherId))).resolves.toEqual([]);
    await expect(as(rivalOwner, () => getProjectFinanceInputs(agSeherId))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("a rival cannot see, approve or reject another tenant's expenses", async () => {
    const pending = await as(owner, () => listPendingExpenses({ projectId: agSeherId }));
    const target = pending[0]!;
    await expect(as(rivalOwner, () => listExpenses({ projectId: agSeherId }))).resolves.toEqual([]);
    await expect(as(rivalOwner, () => approveExpense(target.id))).rejects.toThrow();
    await expect(as(rivalOwner, () => rejectExpense(target.id, "hack"))).rejects.toThrow();
    const still = await db.expense.findUniqueOrThrow({ where: { id: target.id } });
    expect(still.status).toBe("PENDING_APPROVAL");
  });

  it("a rival cannot create an expense on another tenant's project, even if they know its id", async () => {
    await expect(
      as(rivalForeman, () =>
        createExpense({ projectId: agSeherId, estimateItemId: null, category: "MATERIAL", itemName: "x", quantity: "1.000", unit: "ədəd", unitPrice: "1.00", vendorName: null, expenseDate: null }),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("a rival cannot change stage progress on another tenant's project", async () => {
    const stage = await db.projectStage.findFirstOrThrow({ where: { projectId: agSeherId } });
    await expect(as(rivalForeman, () => updateStageProgress(stage.id, 5))).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("role boundaries inside one tenant", () => {
  it("foreman sees only assigned projects and cannot see client prices", async () => {
    const projects = await as(foreman, () => listProjects());
    expect(projects.length).toBe(3); // all three demo projects are assigned to the demo foreman
    await expect(as(foreman, () => listEstimateItems(agSeherId))).rejects.toBeInstanceOf(ForbiddenError);
    const linking = await as(foreman, () => listEstimateItemsForLinking(agSeherId));
    expect(linking.length).toBeGreaterThan(0);
    expect(Object.keys(linking[0]!)).not.toContain("unitClientPrice");
  });

  it("foreman cannot approve expenses; accountant can see the queue", async () => {
    const pending = await as(accountant, () => listPendingExpenses({ projectId: agSeherId }));
    expect(pending.length).toBe(3);
    await expect(as(foreman, () => approveExpense(pending[0]!.id))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("orders the approval queue CRITICAL before WARNING", async () => {
    const pending = await as(owner, () => listPendingExpenses({ projectId: agSeherId }));
    expect(pending.map((p) => p.anomalySeverity)).toEqual(["CRITICAL", "CRITICAL", "WARNING"]);
  });
});

describe("anomaly engine through the DAL", () => {
  it("flags a price spike + unbudgeted spend on create, and approval/rejection is status-guarded", async () => {
    const rivalLine = await db.estimateItem.create({
      data: { projectId: rivalProjectId, name: "Sement", category: "MATERIAL", unit: "kisə", plannedQty: "10", unitCostPrice: "8.00", unitClientPrice: "10.00" },
    });
    const spike = await as(rivalForeman, () =>
      createExpense({ projectId: rivalProjectId, estimateItemId: rivalLine.id, category: "MATERIAL", itemName: "Sement", quantity: "2.000", unit: "kisə", unitPrice: "11.00", vendorName: "Bazar", expenseDate: null }),
    );
    expect(spike.anomalies.reasons.map((r) => r.code)).toEqual(["PRICE_SPIKE"]);
    expect(spike.anomalies.severity).toBe("CRITICAL");

    const unbudgeted = await as(rivalForeman, () =>
      createExpense({ projectId: rivalProjectId, estimateItemId: null, category: "OTHER", itemName: "Generator icarəsi", quantity: "1.000", unit: "gün", unitPrice: "250.00", vendorName: null, expenseDate: null }),
    );
    expect(unbudgeted.anomalies.reasons.map((r) => r.code)).toEqual(["UNBUDGETED_HIGH_EXPENSE"]);

    // duplicate of the unbudgeted one (same name, same amount, within 24h)
    const dup = await as(rivalForeman, () =>
      createExpense({ projectId: rivalProjectId, estimateItemId: null, category: "OTHER", itemName: "Generator icarəsi", quantity: "1.000", unit: "gün", unitPrice: "250.00", vendorName: null, expenseDate: null }),
    );
    expect(dup.anomalies.reasons.map((r) => r.code).sort()).toEqual(["DUPLICATE_RECEIPT", "UNBUDGETED_HIGH_EXPENSE"]);

    await as(rivalOwner, () => approveExpense(spike.id));
    await expect(as(rivalOwner, () => approveExpense(spike.id))).rejects.toThrow(); // already approved
    const audit = await db.auditLog.findMany({ where: { organizationId: rivalOrgId, entityId: spike.id }, select: { action: true } });
    expect(audit.map((a) => a.action).sort()).toEqual(["ANOMALY_OVERRIDDEN", "EXPENSE_APPROVED", "EXPENSE_CREATED"]);

    // qty overrun: 2 approved + 10 new = 12 > 10 × 1.1
    const overrun = await as(rivalForeman, () =>
      createExpense({ projectId: rivalProjectId, estimateItemId: rivalLine.id, category: "MATERIAL", itemName: "Sement", quantity: "10.000", unit: "kisə", unitPrice: "8.00", vendorName: "Başqa bazar", expenseDate: null }),
    );
    expect(overrun.anomalies.reasons.map((r) => r.code)).toEqual(["QTY_OVERRUN"]);
  });
});

describe("finance engine on seeded data", () => {
  it("computes Ağ Şəhər contract value and plan cost from the database", async () => {
    const inputs = await as(owner, () => getProjectFinanceInputs(agSeherId));
    const f = computeProjectFinancials(inputs);
    expect(f.contractValue.toFixed(2)).toBe("73989.40");
    expect(f.plannedInternalCost.toFixed(2)).toBe("53809.70");
    expect(f.clientPaidTotal.toFixed(2)).toBe("45000.00");
    expect(f.pendingCost.toFixed(2)).toBe("746.00"); // 67.20 + 198.80 + 480.00
    expect(f.actualApprovedCost.gt(0)).toBe(true);
  });
});
