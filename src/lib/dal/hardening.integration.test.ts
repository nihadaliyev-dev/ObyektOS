/**
 * Production hardening against the real database: shared (multi-instance) rate limits, Telegram
 * update dedupe, and duplicate-receipt detection under concurrent submissions.
 */
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadAuthContextForUser, type AuthContext } from "@/lib/auth";
import { checkRateLimit, consumeRateLimit, recordFailure, resetRateLimit } from "@/lib/rate-limit";
import { ExpenseInputSchema, ProjectInputSchema } from "@/lib/validation/domain";
import { runAsUser } from "./context";
import { createExpense } from "./expenses";
import { createProject } from "./projects";
import { claimTelegramUpdate } from "./telegram";

const db = new PrismaClient();
const suffix = `${Date.now()}`;
let orgId: string;
let owner: AuthContext;
let projectId: string;

beforeAll(async () => {
  const org = await db.organization.create({ data: { name: `Hardening Test MMC ${suffix}` } });
  orgId = org.id;
  const o = await db.user.create({ data: { organizationId: org.id, email: `hd-owner-${suffix}@test.az`, passwordHash: "x", fullName: "Owner", role: "OWNER" } });
  owner = (await loadAuthContextForUser(o.id))!;
  projectId = await runAsUser(owner, async () => {
    const base = { address: "Bakı", clientName: "Müştəri", clientPhone: "+994 50 111 22 33", areaSqm: "50", packageType: "ECONOMY" };
    return (await createProject(ProjectInputSchema.parse({ ...base, name: "Race mənzil", code: "RC-1" }))).id;
  });
});

afterAll(async () => {
  await db.rateLimitBucket.deleteMany({ where: { key: { contains: suffix } } });
  await db.processedTelegramUpdate.deleteMany({ where: { botKey: { contains: suffix } } });
  await db.expense.deleteMany({ where: { organizationId: orgId } });
  await db.auditLog.deleteMany({ where: { organizationId: orgId } });
  await db.organization.delete({ where: { id: orgId } });
  await db.$disconnect();
});

describe("shared rate limiter", () => {
  it("login: blocks after the limit, then a new window starts after expiry; reset clears it", async () => {
    const key = `login:${suffix}@test.az`;
    const t0 = new Date("2026-01-01T10:00:00Z");
    for (let i = 0; i < 5; i++) {
      expect((await checkRateLimit(key, 5, t0)).allowed).toBe(true);
      await recordFailure(key, 60_000, t0);
    }
    expect(await checkRateLimit(key, 5, new Date(t0.getTime() + 1000))).toEqual({ allowed: false, retryAfterSeconds: 59 });
    expect((await checkRateLimit(key, 5, new Date(t0.getTime() + 60_001))).allowed).toBe(true);
    await resetRateLimit(key);
    expect(await db.rateLimitBucket.count({ where: { key } })).toBe(0);
  });

  it("metered: concurrent requests never exceed the limit", async () => {
    const key = `ai:${suffix}`;
    const now = new Date();
    const results = await Promise.all(Array.from({ length: 20 }, () => consumeRateLimit(key, 7, 60_000, now)));
    expect(results.filter((r) => r.allowed)).toHaveLength(7);
    expect(results.find((r) => !r.allowed)?.retryAfterSeconds).toBe(60);
    // After the window the counter restarts at 1.
    expect((await consumeRateLimit(key, 7, 60_000, new Date(now.getTime() + 60_001))).allowed).toBe(true);
    expect((await db.rateLimitBucket.findUniqueOrThrow({ where: { key } })).count).toBe(1);
  });
});

describe("telegram update dedupe", () => {
  it("exactly one claim wins per bot and update id, even concurrently", async () => {
    const bot = `bot-${suffix}`;
    const claims = await Promise.all(Array.from({ length: 5 }, () => claimTelegramUpdate(bot, 4_000_000_001)));
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await claimTelegramUpdate(`other-${suffix}`, 4_000_000_001)).toBe(true);
    expect(await claimTelegramUpdate(bot, 4_000_000_002)).toBe(true);
  });
});

describe("duplicate receipts under concurrency", () => {
  it("of several simultaneous identical submissions, only the first stays unflagged", async () => {
    const input = ExpenseInputSchema.parse({ projectId, category: "MATERIAL", itemName: "Kafel yapışqanı", quantity: "16", unit: "kisə", unitPrice: "30", vendorName: "Bazar 7" });
    const created = await runAsUser(owner, () => Promise.all(Array.from({ length: 30 }, () => createExpense(input))));
    const rows = await db.expense.findMany({ where: { id: { in: created.map((c) => c.id) } } });
    expect(rows).toHaveLength(30);
    const unflagged = rows.filter((r) => !JSON.stringify(r.anomalyReasons ?? []).includes("DUPLICATE_RECEIPT"));
    expect(unflagged).toHaveLength(1);
  });
});
