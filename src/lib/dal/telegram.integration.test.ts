/**
 * Phase 7 — Prorab Bot handlers against a real PostgreSQL database inside a throwaway tenant, with
 * a recording fake Telegram client and a scripted AI provider (no network): account linking, project
 * selection, receipt intake + owner alert, approve / reject buttons with submitter notifications,
 * /hesabat site logs with one-click publishing, permission and tenant boundaries.
 */
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiProvider } from "@/lib/ai/providers";
import { loadAuthContextForUser } from "@/lib/auth";
import type { TelegramClient, TgCallbackQuery, TgMessage, TgUpdate } from "@/lib/telegram/api";
import { handleUpdate, type BotDeps } from "@/lib/telegram/handlers";
import { ProjectInputSchema } from "@/lib/validation/domain";
import { runAsUser } from "./context";
import { createProject } from "./projects";
import { resolveBotBySecret, type BotIdentity } from "./telegram";

const db = new PrismaClient();
const suffix = `${Date.now()}`;
const tgBase = Number(suffix.slice(-9)) * 10;
const TG = { owner: tgBase + 1, foreman: tgBase + 2, stranger: tgBase + 3 };
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);

let storageDir: string;
let orgId: string;
let ownerId: string;
let foremanId: string;
let projectId: string;
let foreignProjectId: string;
let bot: BotIdentity;

/* ---------- Fake Telegram ---------- */

interface Call {
  method: string;
  chatId?: number | string;
  text?: string;
  options?: unknown;
}

function fakeClient() {
  const calls: Call[] = [];
  let nextId = 1000;
  const sent = (chatId: number | string, text: string): TgMessage => ({ message_id: ++nextId, chat: { id: Number(chatId), type: "private" }, date: 0, text });
  const client = {
    sendMessage: vi.fn(async (chatId: number | string, text: string, options?: unknown) => {
      calls.push({ method: "sendMessage", chatId, text, options });
      return sent(chatId, text);
    }),
    sendPhoto: vi.fn(async (chatId: number | string, fileId: string, caption: string, options?: unknown) => {
      calls.push({ method: "sendPhoto", chatId, text: caption, options });
      return sent(chatId, caption);
    }),
    editMessageText: vi.fn(async (chatId: number | string, _id: number, text: string, markup?: unknown) => {
      calls.push({ method: "editMessageText", chatId, text, options: markup });
      return true as const;
    }),
    editMessageCaption: vi.fn(async (chatId: number | string, _id: number, text: string) => {
      calls.push({ method: "editMessageCaption", chatId, text });
      return true as const;
    }),
    answerCallbackQuery: vi.fn(async (_id: string, text?: string) => {
      calls.push({ method: "answerCallbackQuery", text });
      return true;
    }),
    downloadFile: vi.fn(async () => JPEG),
  };
  return { client: client as unknown as TelegramClient, calls };
}

let tg: ReturnType<typeof fakeClient>;
const provider: AiProvider & { extract: ReturnType<typeof vi.fn> } = {
  name: "openai",
  extract: vi.fn(async () => ({
    vendorName: "Bazar",
    receiptDate: null,
    rawSummaryAz: "Sement.",
    overallConfidence: 0.9,
    items: [{ itemName: "Sement", category: "MATERIAL" as const, quantity: 10, unit: "kisə", unitPrice: 9, totalAmount: 90, matchedEstimateItemId: null, confidence: 0.9 }],
  })),
  transcribe: vi.fn(async () => "on kisə sement"),
};

const deps = (): BotDeps => ({ client: tg.client, bot, appUrl: "https://app.obyektos.test", provider });
let updateId = 1;
let messageId = 1;

function message(from: number, extra: Partial<TgMessage>, chatType = "private"): TgUpdate {
  return { update_id: updateId++, message: { message_id: messageId++, from: { id: from, first_name: "T" }, chat: { id: from, type: chatType }, date: 0, ...extra } };
}

function callback(from: number, data: string, onMessage: Partial<TgMessage> = {}): TgUpdate {
  const cq: TgCallbackQuery = { id: `cq${updateId}`, from: { id: from }, data, message: { message_id: messageId++, chat: { id: from, type: "private" }, date: 0, text: "Mesaj", ...onMessage } };
  return { update_id: updateId++, callback_query: cq };
}

const send = (u: TgUpdate) => handleUpdate(u, deps());
const to = (chat: number) => tg.calls.filter((c) => Number(c.chatId) === chat);
const lastAnswer = () => tg.calls.filter((c) => c.method === "answerCallbackQuery").at(-1)?.text;

beforeAll(async () => {
  storageDir = await mkdtemp(path.join(os.tmpdir(), "obyektos-p7-"));
  process.env.LOCAL_STORAGE_DIR = storageDir;
  process.env.STORAGE_PROVIDER = "local";

  const org = await db.organization.create({ data: { name: `Phase7 Test MMC ${suffix}` } });
  orgId = org.id;
  const [o, f] = await Promise.all([
    db.user.create({ data: { organizationId: org.id, email: `p7-owner-${suffix}@test.az`, passwordHash: "x", fullName: "Direktor Bəy", role: "OWNER", telegramUserId: String(TG.owner) } }),
    db.user.create({ data: { organizationId: org.id, email: `p7-foreman-${suffix}@test.az`, passwordHash: "x", fullName: "Prorab Əli", role: "FOREMAN", telegramLinkCode: `T${suffix.slice(-5)}` } }),
  ]);
  ownerId = o.id;
  foremanId = f.id;
  const owner = (await loadAuthContextForUser(o.id))!;
  await runAsUser(owner, async () => {
    const base = { address: "Bakı", clientName: "Müştəri", clientPhone: "+994 50 111 22 33", areaSqm: "80", packageType: "STANDARD" };
    projectId = (await createProject(ProjectInputSchema.parse({ ...base, name: "Bot mənzil", code: "TG-1", assignedForemanId: f.id }))).id;
    foreignProjectId = (await createProject(ProjectInputSchema.parse({ ...base, name: "Başqa mənzil", code: "TG-2" }))).id;
  });
  bot = { organizationId: orgId, token: "test-token" };
});

afterAll(async () => {
  await db.expense.deleteMany({ where: { organizationId: orgId } });
  await db.dailySiteLog.deleteMany({ where: { project: { organizationId: orgId } } });
  await db.auditLog.deleteMany({ where: { organizationId: orgId } });
  await db.organization.delete({ where: { id: orgId } });
  await db.$disconnect();
  await rm(storageDir, { recursive: true, force: true });
});

beforeEach(() => {
  tg = fakeClient();
});

describe("webhook secret", () => {
  it("rejects missing, malformed and unknown secrets", async () => {
    expect(await resolveBotBySecret(null)).toBeNull();
    expect(await resolveBotBySecret("short")).toBeNull();
    expect(await resolveBotBySecret("bad secret with spaces!!")).toBeNull();
    expect(await resolveBotBySecret(`unknown_${suffix}_0123456789`)).toBeNull();
  });
});

describe("linking and project selection", () => {
  it("ignores group chats and asks unknown users to link", async () => {
    await send(message(TG.stranger, { text: "salam" }, "group"));
    expect(tg.calls).toHaveLength(0);
    await send(message(TG.stranger, { text: "10 kisə sement" }));
    expect(to(TG.stranger)[0]!.text).toContain("bağlı deyil");
  });

  it("rejects a wrong code, then links with the right one and auto-selects the only project", async () => {
    await send(message(TG.foreman, { text: "/start OBYZZZ" }));
    expect(to(TG.foreman)[0]!.text).toContain("Kod yanlışdır");

    await send(message(TG.foreman, { text: `/start ${`t${suffix.slice(-5)}`.toLowerCase()}` }));
    const user = await db.user.findUniqueOrThrow({ where: { id: foremanId } });
    expect(user.telegramUserId).toBe(String(TG.foreman));
    expect(user.telegramLinkCode).toBeNull();
    expect(user.activeProjectId).toBe(projectId);
    expect(to(TG.foreman).at(-1)!.text).toContain("Xoş gəldiniz");
    expect(await db.auditLog.count({ where: { organizationId: orgId, action: "TELEGRAM_LINKED" } })).toBe(1);
  });

  it("/obyekt lists only the foreman's projects; a foreign project cannot be selected", async () => {
    await send(message(TG.foreman, { text: "/obyekt" }));
    const keyboard = JSON.stringify(to(TG.foreman)[0]!.options);
    expect(keyboard).toContain(`pj:${projectId}`);
    expect(keyboard).not.toContain(foreignProjectId);

    await send(callback(TG.foreman, `pj:${foreignProjectId}`));
    expect(lastAnswer()).toBeTruthy();
    expect((await db.user.findUniqueOrThrow({ where: { id: foremanId } })).activeProjectId).toBe(projectId);
  });

  it("a bot of another organization does not see these users", async () => {
    const otherBot: BotIdentity = { organizationId: "cm0000000000000000000000z", token: "x" };
    await handleUpdate(message(TG.foreman, { text: "/obyekt" }), { ...deps(), bot: otherBot });
    expect(to(TG.foreman)[0]!.text).toContain("bağlı deyil");
  });
});

let batchId: string;

describe("receipt intake", () => {
  it("photo → pending batch, redacted summary to the foreman, full alert with buttons to the owner", async () => {
    await send(message(TG.foreman, { photo: [{ file_id: "PHOTO1", file_unique_id: "u1", width: 800, height: 600 }] }));
    const rows = await db.expense.findMany({ where: { projectId, submittedById: foremanId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "PENDING_APPROVAL", source: "TELEGRAM_PHOTO" });
    expect(rows[0]!.receiptImageUrl).toMatch(/^\/api\/files\/org\//);
    batchId = rows[0]!.batchId!;

    const foremanMsgs = to(TG.foreman);
    expect(foremanMsgs[0]!.text).toBe("⏳ Qaimə analiz edilir...");
    const summary = foremanMsgs.find((c) => c.method === "editMessageText")!;
    expect(summary.text).toContain("təsdiqə göndərildi");
    expect(summary.text).not.toContain("Plan:");
    expect(summary.options).toBeUndefined(); // foremen cannot approve

    const ownerMsgs = to(TG.owner);
    expect(ownerMsgs.map((c) => c.method)).toEqual(["sendPhoto", "sendMessage"]);
    expect(ownerMsgs[1]!.text).toContain("Prorab Əli");
    const buttons = JSON.stringify(ownerMsgs[1]!.options);
    expect(buttons).toContain(`ap:${batchId}`);
    expect(buttons).toContain(`rj:${batchId}`);
    expect(buttons).toContain("https://app.obyektos.test/approvals");
  });

  it("a foreman cannot approve with a forged button", async () => {
    await send(callback(TG.foreman, `ap:${batchId}`));
    expect(lastAnswer()).toBeTruthy();
    expect((await db.expense.findFirstOrThrow({ where: { batchId } })).status).toBe("PENDING_APPROVAL");
  });

  it("the owner approves with one tap and the foreman is notified", async () => {
    await send(callback(TG.owner, `ap:${batchId}`, { text: "Yeni qaimə" }));
    expect((await db.expense.findFirstOrThrow({ where: { batchId } })).status).toBe("APPROVED");
    expect(to(TG.owner).find((c) => c.method === "editMessageText")!.text).toContain("Təsdiqləndi");
    expect(lastAnswer()).toContain("təsdiqləndi");
    expect(to(TG.foreman).at(-1)!.text).toContain("Xərcləriniz təsdiqləndi");
  });

  it("text expense → reject button → reason as a reply → rejected with the reason", async () => {
    await send(message(TG.foreman, { text: "10 kisə sement 9 manatdan" }));
    const row = await db.expense.findFirstOrThrow({ where: { projectId, source: "TELEGRAM_TEXT" } });
    tg = fakeClient();

    await send(callback(TG.owner, `rj:${row.batchId}`, { text: "Yeni qaimə\n📍 Bot mənzil" }));
    const prompt = to(TG.owner)[0]!;
    expect(JSON.stringify(prompt.options)).toContain("force_reply");
    const promptPlain = prompt.text!.replace(/<[^>]+>/g, "");

    await send(message(TG.owner, { text: "Qiymət bazardan bahadır", reply_to_message: { message_id: 1, from: { id: 1, is_bot: true }, chat: { id: TG.owner, type: "private" }, date: 0, text: promptPlain } }));
    const rejected = await db.expense.findUniqueOrThrow({ where: { id: row.id } });
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.rejectionReason).toBe("Qiymət bazardan bahadır");
    expect(to(TG.foreman).at(-1)!.text).toContain("Səbəb: <i>Qiymət bazardan bahadır</i>");
  });

  it("asks to pick a project when none is active", async () => {
    await db.user.update({ where: { id: foremanId }, data: { activeProjectId: null } });
    await send(message(TG.foreman, { text: "taksi 15 manat" }));
    expect(to(TG.foreman)[0]!.text).toContain("/obyekt");
    await db.user.update({ where: { id: foremanId }, data: { activeProjectId: projectId } });
  });
});

describe("/hesabat site logs", () => {
  it("photo replying to the prompt creates a hidden log; the owner publishes it with one tap", async () => {
    await send(message(TG.foreman, { text: "/hesabat" }));
    const promptText = to(TG.foreman)[0]!.text!.replace(/<[^>]+>/g, "");
    expect(promptText).toContain("#hesabat");
    tg = fakeClient();

    await send(
      message(TG.foreman, {
        photo: [{ file_id: "SITE1", file_unique_id: "s1", width: 800, height: 600 }],
        caption: "Elektrik naqilləri çəkildi",
        reply_to_message: { message_id: 2, from: { id: 1, is_bot: true }, chat: { id: TG.foreman, type: "private" }, date: 0, text: promptText },
      }),
    );
    const log = await db.dailySiteLog.findFirstOrThrow({ where: { projectId }, orderBy: { createdAt: "desc" } });
    expect(log).toMatchObject({ summary: "Elektrik naqilləri çəkildi", visibleToClient: false, authorId: foremanId });
    expect(log.photoUrls).toHaveLength(1);
    expect(await db.expense.count({ where: { projectId, source: "TELEGRAM_PHOTO" } })).toBe(1); // not filed as an expense

    const alert = to(TG.owner)[0]!;
    expect(alert.method).toBe("sendPhoto");
    expect(JSON.stringify(alert.options)).toContain(`pub:${log.id}`);

    await send(callback(TG.foreman, `pub:${log.id}`, { caption: "Hesabat" }));
    expect((await db.dailySiteLog.findUniqueOrThrow({ where: { id: log.id } })).visibleToClient).toBe(false);

    await send(callback(TG.owner, `pub:${log.id}`, { caption: "Hesabat" }));
    expect((await db.dailySiteLog.findUniqueOrThrow({ where: { id: log.id } })).visibleToClient).toBe(true);
    expect(to(TG.owner).find((c) => c.method === "editMessageCaption")!.text).toContain("Müştəriyə göstərilir");
  });

  it("caption starting with /hesabat works without the prompt", async () => {
    await send(message(TG.foreman, { photo: [{ file_id: "SITE2", file_unique_id: "s2", width: 800, height: 600 }], caption: "/hesabat Kafel bitdi" }));
    expect(await db.dailySiteLog.count({ where: { projectId, summary: "Kafel bitdi" } })).toBe(1);
  });
});

describe("deactivation", () => {
  it("a deactivated user is no longer recognised by the bot", async () => {
    await db.user.update({ where: { id: ownerId }, data: { isActive: false } });
    await send(message(TG.owner, { text: "/obyekt" }));
    expect(to(TG.owner)[0]!.text).toContain("bağlı deyil");
    await db.user.update({ where: { id: ownerId }, data: { isActive: true } });
  });
});
