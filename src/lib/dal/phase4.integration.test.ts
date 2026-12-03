/**
 * Phase 4 write paths against a real PostgreSQL database, inside a throwaway tenant:
 * project → auto-estimate → expense → approval → line-level plan-vs-fact → payments & worker ledger
 * → live financials and chart series. Also checks the bearer-secret and permission boundaries the
 * new pages rely on. The demo tenant is never touched.
 */
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadAuthContextForUser, type AuthContext } from "@/lib/auth";
import { generateEstimate } from "@/lib/engines/estimate-generator";
import { getCashflowSeries, getCategoryBreakdown } from "@/lib/services/dashboard";
import { getPortfolio, getProjectFinancials } from "@/lib/services/metrics";
import { CatalogItemInputSchema, ClientPaymentInputSchema, ProjectInputSchema, WorkerInputSchema, WorkerLedgerInputSchema } from "@/lib/validation/domain";
import { getApprovedSpendByEstimateItem } from "./analytics";
import { createCatalogItem, listCatalogItems } from "./catalog";
import { runAsUser } from "./context";
import { ForbiddenError, NotFoundError } from "./errors";
import { bulkInsertEstimateItems, listEstimateItems } from "./estimates";
import { getProjectWorkbookData, getProposalData } from "./exports";
import { approveExpense, createExpense } from "./expenses";
import { createClientPayment } from "./payments";
import { createProject, deleteProject, getPortalSettings, getProject } from "./projects";
import { addLedgerEntry, createWorker } from "./workers";

const db = new PrismaClient();
const suffix = `${Date.now()}`;
let orgId: string;
let owner: AuthContext;
let foreman: AuthContext;
let projectId: string;

const as = <T,>(ctx: AuthContext, fn: () => Promise<T>) => runAsUser(ctx, fn);

beforeAll(async () => {
  const org = await db.organization.create({ data: { name: `Phase4 Test MMC ${suffix}` } });
  orgId = org.id;
  const [o, f] = await Promise.all([
    db.user.create({ data: { organizationId: org.id, email: `p4-owner-${suffix}@test.az`, passwordHash: "x", fullName: "Test Owner", role: "OWNER" } }),
    db.user.create({ data: { organizationId: org.id, email: `p4-foreman-${suffix}@test.az`, passwordHash: "x", fullName: "Test Foreman", role: "FOREMAN" } }),
  ]);
  owner = (await loadAuthContextForUser(o.id))!;
  foreman = (await loadAuthContextForUser(f.id))!;

  await as(owner, async () => {
    // 4-decimal multipliers must be accepted (Decimal(10,4) column).
    await createCatalogItem(
      CatalogItemInputSchema.parse({
        name: "Test sement", category: "MATERIAL", unit: "kisə", defaultCostPrice: "8,50", defaultClientPrice: "10.50",
        defaultStageName: "Hörgü/Suvaq", qtyPerSqmEconomy: "0.3125", qtyPerSqmStandard: "0.35", qtyPerSqmPremium: "",
      }),
    );
    await createCatalogItem(
      CatalogItemInputSchema.parse({
        name: "Test malyar işi", category: "LABOR", unit: "m²", defaultCostPrice: "12", defaultClientPrice: "18",
        defaultStageName: "Alçıpan/Malyar", qtyPerSqmStandard: "2.8",
      }),
    );
    const project = await createProject(
      ProjectInputSchema.parse({
        name: "Test mənzil", code: "T-1", address: "Bakı", clientName: "Müştəri", clientPhone: "+994 50 111 22 33",
        areaSqm: "100", packageType: "STANDARD", assignedForemanId: f.id,
      }),
    );
    projectId = project.id;
  });
});

afterAll(async () => {
  await db.expense.deleteMany({ where: { organizationId: orgId } });
  await db.auditLog.deleteMany({ where: { organizationId: orgId } });
  await db.organization.delete({ where: { id: orgId } });
  await db.$disconnect();
});

describe("auto-estimate → expense → plan-vs-fact", () => {
  it("generates estimate lines from catalog multipliers and links them to stages", async () => {
    await as(owner, async () => {
      const [project, catalog] = await Promise.all([getProject(projectId), listCatalogItems()]);
      const result = generateEstimate({ areaSqm: "100", packageType: "STANDARD", catalog, stages: project.stages });
      const { count } = await bulkInsertEstimateItems(projectId, result.lines, { replaceExisting: false });
      expect(count).toBe(2);
      const items = await listEstimateItems(projectId);
      const cement = items.find((i) => i.name === "Test sement")!;
      expect(cement.plannedQty.toString()).toBe("35"); // 100 m² × 0.35, discrete unit rounded up
      expect(cement.stage?.name).toBe("Hörgü/Suvaq");
    });
  });

  it("reports approved quantity and amount per estimate line", async () => {
    await as(owner, async () => {
      const cement = (await listEstimateItems(projectId)).find((i) => i.name === "Test sement")!;
      const e = await createExpense({
        projectId, estimateItemId: cement.id, category: "MATERIAL", itemName: "Sement", quantity: "10.000", unit: "kisə",
        unitPrice: "8.50", vendorName: null, expenseDate: new Date(),
      });
      expect(e.anomalies.reasons).toEqual([]);
      // Pending spend is not "fact" yet.
      expect((await getApprovedSpendByEstimateItem(projectId)).get(cement.id)).toBeUndefined();
      await approveExpense(e.id);
      const spend = (await getApprovedSpendByEstimateItem(projectId)).get(cement.id)!;
      expect(spend.quantity?.toString()).toBe("10");
      expect(spend.amount?.toString()).toBe("85");
    });
  });
});

describe("payments, worker ledger and live financials", () => {
  it("feeds client payments and worker cash-out into the project financials and charts", async () => {
    await as(owner, async () => {
      await createClientPayment(ClientPaymentInputSchema.parse({ projectId, amount: "1 000,00", paymentMethod: "CASH", paidAt: new Date().toISOString().slice(0, 10) }));
      const worker = await createWorker(WorkerInputSchema.parse({ fullName: "Usta Test", specialty: "Malyar", phone: "", dailyRate: "" }));
      await addLedgerEntry(WorkerLedgerInputSchema.parse({ projectId, workerId: worker.id, type: "ADVANCE", amount: "200", description: "Avans" }));

      const { financials } = await getProjectFinancials(projectId, 0);
      // Contract = 35 × 10.50 + 280 × 18 = 367.50 + 5 040 = 5 407.50
      expect(financials.contractValue).toBe("5407.50");
      expect(financials.approvedExpenses).toBe("85.00");
      expect(financials.workerCashOut).toBe("200.00");
      expect(financials.actualApprovedCost).toBe("285.00");
      expect(financials.clientPaidTotal).toBe("1000.00");
      expect(financials.clientReceivable).toBe("4407.50");

      const categories = await getCategoryBreakdown({ projectId });
      expect(categories).toEqual([
        { key: "MATERIAL", label: "Material", value: 85 },
        { key: "LABOR", label: "Usta işi", value: 200 },
      ]);
      const cashflow = await getCashflowSeries({ months: 6, projectId });
      expect(cashflow).toHaveLength(6);
      expect(cashflow.at(-1)).toMatchObject({ inflow: 1000, outflow: 285 });

      const portfolio = await getPortfolio({ status: ["ACTIVE"], search: "T-1" });
      expect(portfolio.projects.map((p) => p.code)).toEqual(["T-1"]);
    });
  });
});

describe("export loaders (Phase 5)", () => {
  it("proposal data contains client prices only and is audited", async () => {
    const data = await as(owner, () => getProposalData(projectId));
    expect(data.items).toHaveLength(2);
    for (const item of data.items) {
      expect(Object.keys(item).sort()).toEqual(["id", "name", "plannedQty", "stage", "unit", "unitClientPrice"]);
    }
    expect(data.organization.name).toMatch(/^Phase4 Test MMC/);
    const audit = await db.auditLog.findFirst({ where: { organizationId: orgId, action: "PROPOSAL_PDF_EXPORTED", entityId: projectId } });
    expect(audit?.actorId).toBe(owner.userId);
  });

  it("workbook data includes cost, expenses, payments and ledger for finance roles", async () => {
    const data = await as(owner, () => getProjectWorkbookData(projectId));
    expect(data.estimate.every((e) => e.unitCostPrice !== undefined)).toBe(true);
    expect(data.expenses.map((e) => e.status)).toEqual(["APPROVED"]);
    expect(data.payments).toHaveLength(1);
    expect(data.ledger).toHaveLength(1);
    expect(await db.auditLog.count({ where: { organizationId: orgId, action: "PROJECT_EXCEL_EXPORTED" } })).toBe(1);
  });

  it("foremen cannot export, and other tenants cannot see the project", async () => {
    await expect(as(foreman, () => getProposalData(projectId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(foreman, () => getProjectWorkbookData(projectId))).rejects.toBeInstanceOf(ForbiddenError);
    const demoOwner = await db.user.findUniqueOrThrow({ where: { email: "owner@obyektos.az" }, select: { id: true } });
    const outsider = (await loadAuthContextForUser(demoOwner.id))!;
    await expect(as(outsider, () => getProposalData(projectId))).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("secrets and permissions used by the Phase 4 pages", () => {
  it("never returns the portal token from getProject; only project managers get it", async () => {
    const project = await as(owner, () => getProject(projectId));
    expect("clientPortalToken" in project).toBe(false);
    const portal = await as(owner, () => getPortalSettings(projectId));
    expect(portal.clientPortalToken.length).toBeGreaterThan(20);
    await expect(as(foreman, () => getPortalSettings(projectId))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("keeps the foreman out of catalog, estimate prices, financials and line-level spend", async () => {
    await expect(as(foreman, () => listCatalogItems())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(foreman, () => listEstimateItems(projectId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(foreman, () => getProjectFinancials(projectId, 0))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(foreman, () => getApprovedSpendByEstimateItem(projectId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      as(foreman, () => createCatalogItem(CatalogItemInputSchema.parse({ name: "X", category: "OTHER", unit: "ədəd", defaultCostPrice: "1", defaultClientPrice: "1" }))),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("deleting a project removes its whole tree", async () => {
    await as(owner, () => deleteProject(projectId));
    await expect(as(owner, () => getProject(projectId))).rejects.toBeInstanceOf(NotFoundError);
    const leftovers = await Promise.all([
      db.estimateItem.count({ where: { projectId } }),
      db.expense.count({ where: { projectId } }),
      db.clientPayment.count({ where: { projectId } }),
      db.workerLedgerEntry.count({ where: { projectId } }),
      db.projectStage.count({ where: { projectId } }),
    ]);
    expect(leftovers).toEqual([0, 0, 0, 0, 0]);
  });
});
