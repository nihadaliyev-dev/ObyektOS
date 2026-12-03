import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { serverEnv, telegramEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { openSecret, sealSecret } from "@/lib/secret-box";
import { writeAudit } from "./audit";
import { getScopeWith } from "./context";
import { ConflictError } from "./errors";

/**
 * Telegram identity plumbing.
 *
 * The functions in the first section run WITHOUT a web session: they are called by the webhook
 * after the request has been authenticated by Telegram's secret-token header, and they only map a
 * verified Telegram identity to an ObyektOS user. All business operations afterwards go through the
 * regular DAL inside `runAsUser()`, so permissions and tenant scope are enforced as usual.
 */

const TOKEN_PURPOSE = "telegram-bot-token";

export interface BotIdentity {
  /** null = the shared global bot (any organization); otherwise the organization's own bot. */
  organizationId: string | null;
  token: string;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

const openToken = (sealed: string) => openSecret(sealed, serverEnv().JWT_SECRET, TOKEN_PURPOSE);

/** Maps the X-Telegram-Bot-Api-Secret-Token header to the bot it belongs to, or null. */
export async function resolveBotBySecret(secret: string | null): Promise<BotIdentity | null> {
  if (!secret || !/^[A-Za-z0-9_-]{16,256}$/.test(secret)) return null;
  const env = telegramEnv();
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_WEBHOOK_SECRET && safeEqual(secret, env.TELEGRAM_WEBHOOK_SECRET)) {
    return { organizationId: null, token: env.TELEGRAM_BOT_TOKEN };
  }
  const org = await prisma.organization.findFirst({ where: { telegramWebhookKey: secret }, select: { id: true, telegramBotToken: true, telegramWebhookKey: true } });
  if (!org?.telegramBotToken || !org.telegramWebhookKey || !safeEqual(secret, org.telegramWebhookKey)) return null;
  const token = openToken(org.telegramBotToken);
  return token ? { organizationId: org.id, token } : null;
}

/** The bot that should message this organization's users: its own bot, else the global one. */
export async function botForOrganization(organizationId: string): Promise<BotIdentity | null> {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { telegramBotToken: true } });
  const own = org?.telegramBotToken ? openToken(org.telegramBotToken) : null;
  if (own) return { organizationId, token: own };
  const env = telegramEnv();
  return env.TELEGRAM_BOT_TOKEN ? { organizationId: null, token: env.TELEGRAM_BOT_TOKEN } : null;
}

/**
 * Claims a Telegram update for processing. Telegram redelivers when a response is slow or lost, and
 * several app instances may receive the same update; the primary key makes exactly one claim win.
 */
export async function claimTelegramUpdate(botKey: string, updateId: number): Promise<boolean> {
  const { count } = await prisma.processedTelegramUpdate.createMany({ data: [{ botKey, updateId: BigInt(updateId) }], skipDuplicates: true });
  if (Math.random() < 0.01) {
    // Telegram stops redelivering after ~24 h; keep two days of history.
    prisma.processedTelegramUpdate
      .deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 2 * 24 * 60 * 60_000) } } })
      .catch((error) => console.error("[telegram] dedupe sweep failed", error));
  }
  return count === 1;
}

export interface LinkedUser {
  id: string;
  organizationId: string;
  fullName: string;
  activeProjectId: string | null;
}

const orgFilter = (bot: BotIdentity) => (bot.organizationId ? { organizationId: bot.organizationId } : {});

/** Active user bound to this Telegram account (restricted to the bot's organization for own bots). */
export async function findLinkedUser(bot: BotIdentity, telegramUserId: number): Promise<LinkedUser | null> {
  return prisma.user.findFirst({
    where: { telegramUserId: String(telegramUserId), isActive: true, ...orgFilter(bot) },
    select: { id: true, organizationId: true, fullName: true, activeProjectId: true },
  });
}

export type LinkResult = { ok: true; user: LinkedUser } | { ok: false; reason: "invalid_code" | "already_linked_elsewhere" };

/**
 * `/start CODE`: binds the Telegram account to the user owning the one-time code and burns the code.
 * A Telegram account can belong to only one ObyektOS user at a time.
 */
export async function linkTelegramAccount(bot: BotIdentity, code: string, tg: { id: number; username?: string }): Promise<LinkResult> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({
      where: { telegramLinkCode: code, isActive: true, ...orgFilter(bot) },
      select: { id: true, organizationId: true, fullName: true, activeProjectId: true },
    });
    if (!user) return { ok: false, reason: "invalid_code" } as const;
    const holder = await tx.user.findFirst({ where: { telegramUserId: String(tg.id), id: { not: user.id } }, select: { id: true } });
    if (holder) return { ok: false, reason: "already_linked_elsewhere" } as const;
    await tx.user.update({
      where: { id: user.id },
      data: { telegramUserId: String(tg.id), telegramUsername: tg.username ?? null, telegramLinkCode: null },
    });
    await writeAudit(tx, { organizationId: user.organizationId, userId: user.id }, "TELEGRAM_LINKED", "User", user.id, { username: tg.username ?? null });
    return { ok: true, user } as const;
  });
}

/** Owners who linked Telegram receive receipt and site-log alerts (spec §7.3–7.4). */
export async function listAlertRecipients(organizationId: string, excludeUserId?: string) {
  const rows = await prisma.user.findMany({
    where: { organizationId, role: "OWNER", isActive: true, telegramUserId: { not: null }, id: excludeUserId ? { not: excludeUserId } : undefined },
    select: { id: true, telegramUserId: true },
  });
  return rows.map((r) => ({ id: r.id, chatId: r.telegramUserId! }));
}

export async function telegramChatIdsFor(organizationId: string, userIds: readonly string[]) {
  const rows = await prisma.user.findMany({
    where: { organizationId, id: { in: [...userIds] }, isActive: true, telegramUserId: { not: null } },
    select: { id: true, telegramUserId: true },
  });
  return new Map(rows.map((r) => [r.id, r.telegramUserId!]));
}

/* ---------- Organization's own bot (settings, session-based) ---------- */

export function newWebhookKey(): string {
  return randomBytes(32).toString("base64url"); // 43 chars, valid as Telegram secret_token
}

/** Stores the bot token (encrypted) and the webhook secret after the caller registered the webhook. */
export async function saveOrganizationBot(token: string, webhookKey: string, botUsername: string) {
  const ctx = await getScopeWith("settings:manage");
  try {
    await prisma.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id: ctx.organizationId },
        data: { telegramBotToken: sealSecret(token, serverEnv().JWT_SECRET, TOKEN_PURPOSE), telegramWebhookKey: webhookKey },
      });
      await writeAudit(tx, ctx, "SETTINGS_UPDATED", "Organization", ctx.organizationId, { section: "telegram", bot: botUsername });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictError("Webhook key clash", "Yenidən cəhd edin.");
    throw error;
  }
}

/** The organization's own bot token for server-side calls (webhook status, disconnect). Never sent to the UI. */
export async function getOrganizationBotToken(): Promise<string | null> {
  const ctx = await getScopeWith("settings:manage");
  const org = await prisma.organization.findUnique({ where: { id: ctx.organizationId }, select: { telegramBotToken: true } });
  return org?.telegramBotToken ? openToken(org.telegramBotToken) : null;
}

export async function clearOrganizationBot() {
  const ctx = await getScopeWith("settings:manage");
  await prisma.$transaction(async (tx) => {
    await tx.organization.update({ where: { id: ctx.organizationId }, data: { telegramBotToken: null, telegramWebhookKey: null } });
    await writeAudit(tx, ctx, "SETTINGS_UPDATED", "Organization", ctx.organizationId, { section: "telegram", bot: null });
  });
}
