/**
 * Phase 8 — public client portal against a real PostgreSQL database inside a throwaway tenant:
 * token resolution (disabled / regenerated / malformed → nothing), zero leakage of internal data in
 * the view model that becomes RSC props, and token-scoped file authorization.
 */
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadAuthContextForUser, type AuthContext } from "@/lib/auth";
import { keyFromFileUrl } from "@/lib/storage";
import { ProjectInputSchema } from "@/lib/validation/domain";
import { runAsUser } from "./context";
import { storeBrandingFile, storeProjectFile } from "./files";
import { getPortalView, resolvePortalLogo, resolvePortalPhoto } from "./portal";
import { createProject, getPortalSettings, regeneratePortalToken, setPortalEnabled } from "./projects";

const db = new PrismaClient();
const suffix = `${Date.now()}`;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 9)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPEG_MEDIA = { kind: "image" as const, mime: "image/jpeg", ext: "jpg" };

let storageDir: string;
let orgId: string;
let owner: AuthContext;
let projectId: string;
let otherProjectId: string;
let token: string;
let otherToken: string;
let publishedLogId: string;
const urls = { published: "", hidden: "", receipt: "", otherPublished: "", logo: "" };

const SECRET_MARKERS = {
  costPrice: "7.77", // unitCostPrice — must never appear
  expenseName: `Gizli xərc ${suffix}`,
  workerName: `Gizli Usta ${suffix}`,
  ledgerText: `Avans qeydi ${suffix}`,
  hiddenSummary: `Hələ dərc olunmayıb ${suffix}`,
  projectNote: `Daxili qeyd ${suffix}`,
  paymentNote: `Ödəniş qeydi ${suffix}`,
};

beforeAll(async () => {
  storageDir = await mkdtemp(path.join(os.tmpdir(), "obyektos-p8-"));
  process.env.LOCAL_STORAGE_DIR = storageDir;
  process.env.STORAGE_PROVIDER = "local";

  const org = await db.organization.create({ data: { name: `Phase8 Test MMC ${suffix}`, phone: "+994 12 555 00 00" } });
  orgId = org.id;
  const o = await db.user.create({ data: { organizationId: org.id, email: `p8-owner-${suffix}@test.az`, passwordHash: "x", fullName: "Owner", role: "OWNER" } });
  owner = (await loadAuthContextForUser(o.id))!;

  await runAsUser(owner, async () => {
    const base = { address: "Bakı, Nəsimi r.", clientName: "Leyla xanım", clientPhone: "+994 50 111 22 33", areaSqm: "90", packageType: "STANDARD" };
    projectId = (await createProject(ProjectInputSchema.parse({ ...base, name: "Portal mənzil", code: "PT-1" }))).id;
    otherProjectId = (await createProject(ProjectInputSchema.parse({ ...base, name: "Digər portal", code: "PT-2" }))).id;
    token = (await getPortalSettings(projectId)).clientPortalToken;
    otherToken = (await getPortalSettings(otherProjectId)).clientPortalToken;

    urls.published = await storeProjectFile(projectId, "site-logs", JPEG, JPEG_MEDIA);
    urls.hidden = await storeProjectFile(projectId, "site-logs", JPEG, JPEG_MEDIA);
    urls.receipt = await storeProjectFile(projectId, "receipts", JPEG, JPEG_MEDIA);
    urls.otherPublished = await storeProjectFile(otherProjectId, "site-logs", JPEG, JPEG_MEDIA);
    urls.logo = await storeBrandingFile(PNG, { kind: "image", mime: "image/png", ext: "png" });
  });

  await db.organization.update({ where: { id: orgId }, data: { logoUrl: urls.logo } });
  await db.project.update({ where: { id: projectId }, data: { notes: SECRET_MARKERS.projectNote } });
  const stage = await db.projectStage.findFirstOrThrow({ where: { projectId }, orderBy: { orderIndex: "asc" } });
  await db.projectStage.update({ where: { id: stage.id }, data: { progressPct: 100, status: "COMPLETED" } });
  const item = await db.estimateItem.create({
    data: { projectId, stageId: stage.id, name: "Sement", category: "MATERIAL", unit: "kisə", plannedQty: 100, unitCostPrice: SECRET_MARKERS.costPrice, unitClientPrice: 10.5 },
  });
  await db.expense.create({
    data: {
      organizationId: orgId, projectId, estimateItemId: item.id, submittedById: o.id, status: "APPROVED", source: "WEB", category: "MATERIAL",
      itemName: SECRET_MARKERS.expenseName, quantity: 1, unit: "ədəd", unitPrice: 123.45, totalAmount: 123.45, receiptImageUrl: urls.receipt,
    },
  });
  const worker = await db.worker.create({ data: { organizationId: orgId, fullName: SECRET_MARKERS.workerName, specialty: "Malyar" } });
  await db.workerLedgerEntry.create({ data: { organizationId: orgId, projectId, workerId: worker.id, type: "ADVANCE", amount: 300, description: SECRET_MARKERS.ledgerText } });
  await db.clientPayment.create({ data: { organizationId: orgId, projectId, amount: 400, paymentMethod: "BANK_TRANSFER", note: SECRET_MARKERS.paymentNote, referenceNo: "REF-SECRET" } });
  await db.dailySiteLog.createMany({
    data: [
      { projectId, stageId: stage.id, authorId: o.id, summary: "Söküntü bitdi", photoUrls: [urls.published, "https://images.example.com/a.jpg"], visibleToClient: true },
      { projectId, authorId: o.id, summary: SECRET_MARKERS.hiddenSummary, photoUrls: [urls.hidden], visibleToClient: false },
      { projectId: otherProjectId, authorId: o.id, summary: "Digər", photoUrls: [urls.otherPublished], visibleToClient: true },
    ],
  });
});

afterAll(async () => {
  await db.expense.deleteMany({ where: { organizationId: orgId } });
  await db.dailySiteLog.deleteMany({ where: { project: { organizationId: orgId } } });
  await db.auditLog.deleteMany({ where: { organizationId: orgId } });
  await db.organization.delete({ where: { id: orgId } });
  await db.$disconnect();
  await rm(storageDir, { recursive: true, force: true });
});

describe("portal view", () => {
  it("shows client-facing figures, stages and published logs only", async () => {
    const view = (await getPortalView(token))!;
    expect(view).not.toBeNull();
    expect(view.project).toMatchObject({ name: "Portal mənzil", clientName: "Leyla xanım" });
    expect(view.organization.phone).toBe("+994 12 555 00 00");
    expect(view.finance).toMatchObject({ contractValue: "1050.00", paidTotal: "400.00", remaining: "650.00" });
    expect(view.finance.payments).toEqual([{ date: expect.any(String), amount: "400.00", method: "BANK_TRANSFER" }]);
    expect(view.stages[0]).toMatchObject({ status: "COMPLETED", progressPct: 100 });
    expect(view.progressPct).toBeGreaterThan(0);
    expect(view.logs).toHaveLength(1);
    expect(view.logs[0]!.photos.map((p) => p.src)).toEqual([`/api/portal/${token}/photos/${view.logs[0]!.id}/0`, "https://images.example.com/a.jpg"]);
    expect(view.organization.logoSrc).toBe(`/api/portal/${token}/logo`);
    publishedLogId = view.logs[0]!.id;
  });

  it("never carries internal data (the whole view model becomes RSC props)", async () => {
    const json = JSON.stringify(await getPortalView(token));
    for (const [name, marker] of Object.entries(SECRET_MARKERS)) expect(json, name).not.toContain(marker);
    for (const forbidden of ["unitCostPrice", "costPrice", "margin", "profit", "anomal", "expense", "ledger", "REF-SECRET", "/api/files/", keyFromFileUrl(urls.receipt)!, keyFromFileUrl(urls.hidden)!, orgId, projectId]) {
      expect(json.toLowerCase(), forbidden).not.toContain(forbidden.toLowerCase());
    }
  });

  it("returns nothing for malformed, unknown, disabled or regenerated tokens", async () => {
    expect(await getPortalView("")).toBeNull();
    expect(await getPortalView("../../etc/passwd")).toBeNull();
    expect(await getPortalView("x".repeat(30))).toBeNull();

    await runAsUser(owner, () => setPortalEnabled(otherProjectId, false));
    expect(await getPortalView(otherToken)).toBeNull();
    expect(await resolvePortalLogo(otherToken)).toBeNull();
    await runAsUser(owner, () => setPortalEnabled(otherProjectId, true));
    expect(await getPortalView(otherToken)).not.toBeNull();

    const fresh = await runAsUser(owner, () => regeneratePortalToken(otherProjectId));
    expect(fresh).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await getPortalView(otherToken)).toBeNull();
    expect(await getPortalView(fresh)).not.toBeNull();
    otherToken = fresh;
  });
});

describe("portal file access", () => {
  const key = (u: string) => keyFromFileUrl(u)!;
  const logIdBySummary = async (summary: string) => (await db.dailySiteLog.findFirstOrThrow({ where: { summary } })).id;

  it("serves published photos of the token's project and the current logo", async () => {
    expect(await resolvePortalPhoto(token, publishedLogId, 0)).toBe(key(urls.published));
    expect(await resolvePortalLogo(token)).toBe(key(urls.logo));
    expect(await resolvePortalPhoto(otherToken, await logIdBySummary("Digər"), 0)).toBe(key(urls.otherPublished));
  });

  it("refuses external URLs, out-of-range indexes, unpublished logs and other projects' logs", async () => {
    expect(await resolvePortalPhoto(token, publishedLogId, 1)).toBeNull(); // external URL is not proxied
    expect(await resolvePortalPhoto(token, publishedLogId, 7)).toBeNull();
    expect(await resolvePortalPhoto(token, publishedLogId, -1)).toBeNull();
    expect(await resolvePortalPhoto(token, await logIdBySummary(SECRET_MARKERS.hiddenSummary), 0)).toBeNull();
    expect(await resolvePortalPhoto(token, await logIdBySummary("Digər"), 0)).toBeNull();
    expect(await resolvePortalPhoto(otherToken, publishedLogId, 0)).toBeNull();
    expect(await resolvePortalPhoto("not-a-real-token-123456789", publishedLogId, 0)).toBeNull();
    expect(await resolvePortalPhoto(token, "../../etc", 0)).toBeNull();
  });

  it("a receipt key smuggled into a published log is still refused", async () => {
    const log = await db.dailySiteLog.create({ data: { projectId, authorId: owner.userId, summary: "Smuggle", photoUrls: [urls.receipt, urls.otherPublished], visibleToClient: true } });
    expect(await resolvePortalPhoto(token, log.id, 0)).toBeNull();
    expect(await resolvePortalPhoto(token, log.id, 1)).toBeNull();
    await db.dailySiteLog.delete({ where: { id: log.id } });
  });

  it("unpublishing a log or removing the logo revokes access immediately", async () => {
    await db.dailySiteLog.update({ where: { id: publishedLogId }, data: { visibleToClient: false } });
    expect(await resolvePortalPhoto(token, publishedLogId, 0)).toBeNull();
    await db.organization.update({ where: { id: orgId }, data: { logoUrl: null } });
    expect(await resolvePortalLogo(token)).toBeNull();
  });
});
