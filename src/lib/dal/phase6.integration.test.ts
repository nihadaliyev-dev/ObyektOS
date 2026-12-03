/**
 * Phase 6 against a real PostgreSQL database inside a throwaway tenant: AI intake pipeline with a
 * scripted provider (no network) → atomic expense batch + anomaly engine + private receipt storage,
 * file access isolation (org / assigned project), and the foreman budget redaction.
 */
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AiProvider } from "@/lib/ai/providers";
import type { ReceiptExtraction } from "@/lib/ai/schemas";
import { loadAuthContextForUser, type AuthContext } from "@/lib/auth";
import { generateEstimate } from "@/lib/engines/estimate-generator";
import { toExpenseDTO } from "@/lib/services/dto";
import { intakeExpenses } from "@/lib/services/receipt-intake";
import { keyFromFileUrl, storage } from "@/lib/storage";
import { CatalogItemInputSchema, ProjectInputSchema } from "@/lib/validation/domain";
import { createCatalogItem, listCatalogItems } from "./catalog";
import { runAsUser } from "./context";
import { InvalidStateError, NotFoundError } from "./errors";
import { bulkInsertEstimateItems, listEstimateItems } from "./estimates";
import { approveBatch, createExpenseBatch, listExpenses } from "./expenses";
import { discardStoredFiles, readProjectFile, storeProjectFile } from "./files";
import { createProject, getProject } from "./projects";

const db = new PrismaClient();
const suffix = `${Date.now()}`;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
const JPEG_MEDIA = { kind: "image" as const, mime: "image/jpeg", ext: "jpg" };

let storageDir: string;
let orgId: string;
let owner: AuthContext;
let foreman: AuthContext;
let otherForeman: AuthContext;
let projectId: string;
let otherProjectId: string;
let cementId: string;

const as = <T,>(ctx: AuthContext, fn: () => Promise<T>) => runAsUser(ctx, fn);

function scripted(reply: (prompt: string) => ReceiptExtraction): AiProvider & { extract: ReturnType<typeof vi.fn> } {
  return {
    name: "openai",
    extract: vi.fn(async (req: { systemPrompt: string }) => reply(req.systemPrompt)),
    transcribe: vi.fn(async () => "on kisə sement"),
  };
}

beforeAll(async () => {
  storageDir = await mkdtemp(path.join(os.tmpdir(), "obyektos-p6-"));
  process.env.LOCAL_STORAGE_DIR = storageDir;
  process.env.STORAGE_PROVIDER = "local";

  const org = await db.organization.create({ data: { name: `Phase6 Test MMC ${suffix}` } });
  orgId = org.id;
  const [o, f, f2] = await Promise.all([
    db.user.create({ data: { organizationId: org.id, email: `p6-owner-${suffix}@test.az`, passwordHash: "x", fullName: "Owner", role: "OWNER" } }),
    db.user.create({ data: { organizationId: org.id, email: `p6-foreman-${suffix}@test.az`, passwordHash: "x", fullName: "Prorab", role: "FOREMAN" } }),
    db.user.create({ data: { organizationId: org.id, email: `p6-foreman2-${suffix}@test.az`, passwordHash: "x", fullName: "Prorab 2", role: "FOREMAN" } }),
  ]);
  owner = (await loadAuthContextForUser(o.id))!;
  foreman = (await loadAuthContextForUser(f.id))!;
  otherForeman = (await loadAuthContextForUser(f2.id))!;

  await as(owner, async () => {
    await createCatalogItem(
      CatalogItemInputSchema.parse({
        name: "Norm Sement 400", category: "MATERIAL", unit: "kisə", defaultCostPrice: "8.50", defaultClientPrice: "10.50",
        defaultStageName: "Hörgü/Suvaq", qtyPerSqmStandard: "0.35",
      }),
    );
    const base = { address: "Bakı", clientName: "Müştəri", clientPhone: "+994 50 111 22 33", areaSqm: "100", packageType: "STANDARD" };
    const project = await createProject(ProjectInputSchema.parse({ ...base, name: "AI mənzil", code: "AI-1", assignedForemanId: f.id }));
    const other = await createProject(ProjectInputSchema.parse({ ...base, name: "Digər mənzil", code: "AI-2", assignedForemanId: f2.id }));
    projectId = project.id;
    otherProjectId = other.id;
    const [p, catalog] = await Promise.all([getProject(projectId), listCatalogItems()]);
    await bulkInsertEstimateItems(projectId, generateEstimate({ areaSqm: "100", packageType: "STANDARD", catalog, stages: p.stages }).lines, { replaceExisting: false });
    cementId = (await listEstimateItems(projectId))[0]!.id;
  });
});

afterAll(async () => {
  await db.expense.deleteMany({ where: { organizationId: orgId } });
  await db.auditLog.deleteMany({ where: { organizationId: orgId } });
  await db.organization.delete({ where: { id: orgId } });
  await db.$disconnect();
  await rm(storageDir, { recursive: true, force: true });
});

let receiptUrl: string;
let batchId: string;

describe("AI intake pipeline", () => {
  it("files every receipt line as one pending batch with matches, anomalies and the stored photo", async () => {
    const provider = scripted((prompt) => {
      expect(prompt).toContain(cementId); // the estimate is injected into the prompt
      return {
        vendorName: "Dərnəgül Tikinti Bazarı, Mağaza 14",
        receiptDate: null,
        rawSummaryAz: "Sement və fəhlə pulu.",
        overallConfidence: 0.92,
        items: [
          { itemName: "Norm sement", category: "MATERIAL", quantity: 10, unit: "меш", unitPrice: 11, totalAmount: 110, matchedEstimateItemId: cementId, confidence: 0.95 },
          { itemName: "Fəhlə pulu", category: "LABOR", quantity: 1, unit: "gün", unitPrice: 0, totalAmount: 50, matchedEstimateItemId: null, confidence: 0.9 },
        ],
      };
    });

    const result = await as(foreman, () => intakeExpenses(projectId, { kind: "image", data: JPEG, media: JPEG_MEDIA }, "WEB", { provider }));
    expect(result.lines).toHaveLength(2);
    expect(result.total).toBe("160.00");
    expect(result.lines[0]).toMatchObject({ unit: "kisə", estimateItemName: "Norm Sement 400", matchSource: "ai", anomalies: [{ code: "PRICE_SPIKE", severity: "CRITICAL" }] });
    expect(result.lines[1]).toMatchObject({ unitPrice: "50.00", mathCorrected: true, estimateItemName: null, anomalies: [] });

    const rows = await db.expense.findMany({ where: { batchId: result.batchId }, orderBy: { createdAt: "asc" } });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === "PENDING_APPROVAL" && r.source === "WEB" && r.submittedById === foreman.userId)).toBe(true);
    expect(rows[0]!.estimateItemId).toBe(cementId);
    expect(rows[0]!.vendorName).toBe("Dərnəgül Tikinti Bazarı, Mağaza 14");
    expect(rows[0]!.rawTranscript).toBe("Sement və fəhlə pulu.");
    expect(rows[1]!.aiConfidence?.toString()).toBe("0.75"); // 0.9 − 0.15 math penalty
    expect(rows[1]!.totalAmount.toString()).toBe("50");
    expect(rows[0]!.receiptImageUrl).toMatch(/^\/api\/files\/org\//);
    expect(rows[0]!.receiptImageUrl).toBe(rows[1]!.receiptImageUrl);

    receiptUrl = rows[0]!.receiptImageUrl!;
    batchId = result.batchId;
    expect((await storage().get(keyFromFileUrl(receiptUrl)!))?.body.equals(JPEG)).toBe(true);
  });

  it("text input stores what was written and no photo", async () => {
    const provider = scripted(() => ({
      vendorName: null,
      receiptDate: null,
      rawSummaryAz: "Taksi.",
      overallConfidence: 0.9,
      items: [{ itemName: "Taksi", category: "LOGISTICS", quantity: 1, unit: "reys", unitPrice: 15, totalAmount: 15, matchedEstimateItemId: null, confidence: 0.9 }],
    }));
    const result = await as(foreman, () => intakeExpenses(projectId, { kind: "text", text: "taksi 15 man" }, "WEB", { provider }));
    const row = await db.expense.findFirstOrThrow({ where: { batchId: result.batchId } });
    expect(row.receiptImageUrl).toBeNull();
    expect(row.rawTranscript).toBe("taksi 15 man");
  });

  it("refuses closed or foreign projects before paying for an AI call", async () => {
    const provider = scripted(() => {
      throw new Error("must not be called");
    });
    await expect(as(foreman, () => intakeExpenses(otherProjectId, { kind: "text", text: "10 kisə sement" }, "WEB", { provider }))).rejects.toBeInstanceOf(NotFoundError);
    await db.project.update({ where: { id: otherProjectId }, data: { status: "COMPLETED" } });
    await expect(as(owner, () => intakeExpenses(otherProjectId, { kind: "text", text: "10 kisə sement" }, "WEB", { provider }))).rejects.toBeInstanceOf(InvalidStateError);
    expect(provider.extract).not.toHaveBeenCalled();
  });

  it("saves a batch atomically: one invalid line rolls back all of them", async () => {
    const before = await db.expense.count({ where: { projectId } });
    const otherItem = await db.estimateItem.create({
      data: { projectId: otherProjectId, name: "Yad sətir", category: "MATERIAL", unit: "ədəd", plannedQty: 1, unitCostPrice: 1, unitClientPrice: 1 },
    });
    const good = { category: "MATERIAL" as const, itemName: "A", quantity: "1", unit: "ədəd", unitPrice: "1.00", vendorName: null, expenseDate: null, estimateItemId: null };
    await expect(
      as(owner, () =>
        createExpenseBatch(
          projectId,
          [
            { input: good, aiConfidence: "0.900", totalAmountOverride: "1.00" },
            { input: { ...good, estimateItemId: otherItem.id }, aiConfidence: "0.900", totalAmountOverride: "1.00" },
          ],
          { source: "WEB" },
        ),
      ),
    ).rejects.toBeInstanceOf(InvalidStateError);
    expect(await db.expense.count({ where: { projectId } })).toBe(before);
  });

  it("the owner approves the receipt as one batch", async () => {
    const { count } = await as(owner, () => approveBatch(batchId));
    expect(count).toBe(2);
  });
});

describe("private file access", () => {
  it("serves the receipt to the owner and the assigned foreman only", async () => {
    const key = keyFromFileUrl(receiptUrl)!;
    expect((await as(owner, () => readProjectFile(key))).contentType).toBe("image/jpeg");
    expect((await as(foreman, () => readProjectFile(key))).body.equals(JPEG)).toBe(true);
    await expect(as(otherForeman, () => readProjectFile(key))).rejects.toBeInstanceOf(NotFoundError);
    const demoOwner = await db.user.findUniqueOrThrow({ where: { email: "owner@obyektos.az" }, select: { id: true } });
    const outsider = (await loadAuthContextForUser(demoOwner.id))!;
    await expect(as(outsider, () => readProjectFile(key))).rejects.toBeInstanceOf(NotFoundError);
    await expect(as(owner, () => readProjectFile("org/../../.env"))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("site-log uploads accept images for accessible projects only, and can be discarded", async () => {
    await expect(as(foreman, () => storeProjectFile(projectId, "site-logs", Buffer.from("OggS"), { kind: "audio", mime: "audio/ogg", ext: "ogg" }))).rejects.toBeInstanceOf(
      InvalidStateError,
    );
    await expect(as(otherForeman, () => storeProjectFile(projectId, "site-logs", JPEG, JPEG_MEDIA))).rejects.toBeInstanceOf(NotFoundError);
    const url = await as(foreman, () => storeProjectFile(projectId, "site-logs", JPEG, JPEG_MEDIA));
    const key = keyFromFileUrl(url)!;
    expect(await storage().get(key)).not.toBeNull();
    // Another tenant cannot delete it; the owning tenant can.
    const demoOwner = await db.user.findUniqueOrThrow({ where: { email: "owner@obyektos.az" }, select: { id: true } });
    await as((await loadAuthContextForUser(demoOwner.id))!, () => discardStoredFiles([url]));
    expect(await storage().get(key)).not.toBeNull();
    await as(owner, () => discardStoredFiles([url, "https://example.com/x.jpg"]));
    expect(await storage().get(key)).toBeNull();
  });
});

describe("foreman budget redaction on real rows", () => {
  it("the foreman's expense DTOs carry no planned cost, the owner's do", async () => {
    const foremanRows = await as(foreman, () => listExpenses({ projectId }));
    const cementRow = foremanRows.find((r) => r.estimateItemId === cementId)!;
    const foremanDto = toExpenseDTO(cementRow, { finance: false });
    expect(foremanDto.estimateItem).toMatchObject({ unitCostPrice: null, plannedQty: null });
    expect(JSON.stringify(foremanDto)).not.toMatch(/8\.50/);
    expect(toExpenseDTO(cementRow, { finance: true }).estimateItem?.unitCostPrice).toBe("8.50");
  });
});
