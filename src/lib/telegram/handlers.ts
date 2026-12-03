import "server-only";
import type { ExpenseSource } from "@prisma/client";
import { AiProviderError, type AiProvider } from "@/lib/ai/providers";
import { loadAuthContextForUser, type AuthContext } from "@/lib/auth";
import { can } from "@/lib/auth/permissions";
import { runAsUser } from "@/lib/dal/context";
import { isDalError } from "@/lib/dal/errors";
import { approveBatch, rejectBatch } from "@/lib/dal/expenses";
import { storeProjectFile } from "@/lib/dal/files";
import { listSelectableProjects, setActiveProject } from "@/lib/dal/projects";
import { createSiteLog, setSiteLogVisibility } from "@/lib/dal/site-logs";
import { findLinkedUser, linkTelegramAccount, listAlertRecipients, type BotIdentity } from "@/lib/dal/telegram";
import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, sniffMedia, type MediaKind } from "@/lib/media";
import { intakeExpenses, redactIntakeResult, type IntakeInput } from "@/lib/services/receipt-intake";
import { notifyDecision } from "@/lib/services/telegram-notify";
import { RejectExpenseSchema, SiteLogInputSchema } from "@/lib/validation/domain";
import { TelegramApiError, type TelegramClient, type TgCallbackQuery, type TgMessage, type TgUpdate } from "./api";
import {
  ANALYZING,
  HELP,
  HESABAT_MARKER,
  NO_ACTIVE_PROJECT,
  NOT_LINKED,
  approvalKeyboard,
  batchIdFromRejectPrompt,
  decidedSuffix,
  decodeCallback,
  esc,
  hesabatPrompt,
  normalizeLinkCode,
  ownerAlert,
  parseCommand,
  projectKeyboard,
  publishKeyboard,
  rejectPrompt,
  siteLogAlert,
  submitterSummary,
  welcome,
} from "./format";

/**
 * Prorab Bot update processing (spec §7). Every business operation runs through the regular DAL
 * inside `runAsUser()` for the ObyektOS user bound to the Telegram account, so role permissions,
 * project assignment and tenant scope are exactly those of the web app.
 *
 * Follow-ups (site-log photo after /hesabat, rejection reason) are stateless: they are replies to
 * messages the bot itself sent, which carry a marker.
 */
export interface BotDeps {
  client: TelegramClient;
  bot: BotIdentity;
  /** Public app URL; the "Paneldə aç" button is only added for https URLs (Telegram rejects others). */
  appUrl: string;
  provider?: AiProvider;
}

interface Session {
  ctx: AuthContext;
  chatId: number;
  activeProjectId: string | null;
}

const GENERIC_ERROR = "⚠️ Xəta baş verdi. Bir az sonra yenidən cəhd edin.";

function userMessage(error: unknown): string {
  if (error instanceof AiProviderError) return `⚠️ ${esc(error.messageAz)}`;
  if (isDalError(error)) return `⚠️ ${esc(error.messageAz)}`;
  if (error instanceof TelegramApiError && error.status === 413) return "⚠️ Fayl çox böyükdür (şəkil ≤ 8 MB, səs ≤ 10 MB).";
  console.error("[telegram] handler error", error);
  return GENERIC_ERROR;
}

const panelUrl = (deps: BotDeps, path: string) => (deps.appUrl.startsWith("https://") ? `${deps.appUrl.replace(/\/$/, "")}${path}` : null);

export async function handleUpdate(update: TgUpdate, deps: BotDeps): Promise<void> {
  if (update.message) await onMessage(update.message, deps);
  else if (update.callback_query) await onCallback(update.callback_query, deps);
}

/* ---------- Identity ---------- */

async function sessionFor(deps: BotDeps, telegramUserId: number, chatId: number): Promise<Session | null> {
  const user = await findLinkedUser(deps.bot, telegramUserId);
  if (!user) return null;
  const ctx = await loadAuthContextForUser(user.id, user.organizationId);
  return ctx ? { ctx, chatId, activeProjectId: user.activeProjectId } : null;
}

/* ---------- Messages ---------- */

async function onMessage(msg: TgMessage, deps: BotDeps): Promise<void> {
  // Private chats only: a receipt posted in a group must not be filed under whoever forwarded it.
  if (msg.chat.type !== "private" || !msg.from || msg.from.is_bot) return;
  const { client } = deps;
  const command = parseCommand(msg.text);

  try {
    if (command?.name === "start" && command.arg) return await onLink(msg, normalizeLinkCode(command.arg), deps);

    const session = await sessionFor(deps, msg.from.id, msg.chat.id);
    if (!session) {
      await client.sendMessage(msg.chat.id, NOT_LINKED);
      return;
    }
    await runAsUser(session.ctx, () => routeLinked(msg, command, session, deps));
  } catch (error) {
    await client.sendMessage(msg.chat.id, userMessage(error)).catch(() => undefined);
  }
}

async function onLink(msg: TgMessage, code: string, deps: BotDeps): Promise<void> {
  const result = await linkTelegramAccount(deps.bot, code, { id: msg.from!.id, username: msg.from!.username });
  if (!result.ok) {
    await deps.client.sendMessage(
      msg.chat.id,
      result.reason === "invalid_code"
        ? "❌ Kod yanlışdır və ya artıq istifadə olunub. Direktordan yeni kod istəyin."
        : "❌ Bu Telegram hesabı artıq başqa ObyektOS istifadəçisinə bağlıdır. Direktora müraciət edin.",
    );
    return;
  }
  const ctx = await loadAuthContextForUser(result.user.id, result.user.organizationId);
  if (!ctx) return;
  await runAsUser(ctx, async () => {
    const projects = await listSelectableProjects();
    // With a single site there is nothing to choose: select it right away.
    let activeName = projects.find((p) => p.id === result.user.activeProjectId)?.name ?? null;
    if (!activeName && projects.length === 1) {
      await setActiveProject(projects[0]!.id);
      activeName = projects[0]!.name;
    }
    await deps.client.sendMessage(msg.chat.id, welcome(ctx.fullName, ctx.organizationName, projects, activeName));
  });
}

type Command = ReturnType<typeof parseCommand>;

async function routeLinked(msg: TgMessage, command: Command, session: Session, deps: BotDeps): Promise<void> {
  const { client } = deps;
  const chatId = session.chatId;
  const replyToBot = msg.reply_to_message?.from?.is_bot ? msg.reply_to_message : null;
  const replyText = replyToBot ? (replyToBot.text ?? replyToBot.caption ?? "") : "";

  // Rejection reason typed as a reply to the bot's prompt.
  const rejectBatchId = replyToBot ? batchIdFromRejectPrompt(replyText) : null;
  if (rejectBatchId && msg.text && !command) return onRejectReason(rejectBatchId, msg.text, session, deps);

  const captionCommand = parseCommand(msg.caption);
  const isSitePhoto = (captionCommand?.name === "hesabat" || replyText.includes(HESABAT_MARKER)) && Boolean(msg.photo || msg.document);
  if (isSitePhoto) return onSiteLogPhoto(msg, captionCommand?.name === "hesabat" ? captionCommand.arg : (msg.caption ?? null), session, deps);

  if (command) {
    switch (command.name) {
      case "start": {
        const projects = await listSelectableProjects();
        const active = projects.find((p) => p.id === session.activeProjectId)?.name ?? null;
        await client.sendMessage(chatId, welcome(session.ctx.fullName, session.ctx.organizationName, projects, active));
        return;
      }
      case "obyekt": {
        const projects = await listSelectableProjects();
        if (projects.length === 0) {
          await client.sendMessage(chatId, "Sizə təyin edilmiş aktiv obyekt yoxdur.");
          return;
        }
        await client.sendMessage(chatId, "📍 Aktiv obyekti seçin:", { replyMarkup: projectKeyboard(projects, session.activeProjectId) });
        return;
      }
      case "hesabat":
        await client.sendMessage(chatId, hesabatPrompt(), { replyMarkup: { force_reply: true, input_field_placeholder: "Şəkil + izah" } });
        return;
      default:
        await client.sendMessage(chatId, HELP);
        return;
    }
  }

  // Everything else is an expense: photo / image document, voice / audio, or plain text.
  const kind: { media: MediaKind; fileId: string; source: ExpenseSource } | { text: string } | null = msg.photo?.length
    ? { media: "image", fileId: msg.photo.at(-1)!.file_id, source: "TELEGRAM_PHOTO" }
    : msg.document?.mime_type?.startsWith("image/")
      ? { media: "image", fileId: msg.document.file_id, source: "TELEGRAM_PHOTO" }
      : msg.voice
        ? { media: "audio", fileId: msg.voice.file_id, source: "TELEGRAM_VOICE" }
        : msg.audio
          ? { media: "audio", fileId: msg.audio.file_id, source: "TELEGRAM_VOICE" }
          : msg.text
            ? { text: msg.text }
            : null;
  if (!kind) {
    await client.sendMessage(chatId, "Bu növ mesajı emal edə bilmirəm. Qaimənin şəklini, səsli mesaj və ya mətn göndərin.");
    return;
  }
  await onExpense(msg, kind, session, deps);
}

async function activeProject(session: Session) {
  const projects = await listSelectableProjects();
  return projects.find((p) => p.id === session.activeProjectId) ?? null;
}

async function onExpense(
  msg: TgMessage,
  kind: { media: MediaKind; fileId: string; source: ExpenseSource } | { text: string },
  session: Session,
  deps: BotDeps,
): Promise<void> {
  const { client } = deps;
  const project = await activeProject(session);
  if (!project) {
    await client.sendMessage(session.chatId, NO_ACTIVE_PROJECT);
    return;
  }
  const pending = await client.sendMessage(session.chatId, ANALYZING, { replyTo: msg.message_id });
  try {
    let input: IntakeInput;
    let source: ExpenseSource;
    if ("text" in kind) {
      input = { kind: "text", text: kind.text };
      source = "TELEGRAM_TEXT";
    } else {
      const data = await client.downloadFile(kind.fileId, kind.media === "image" ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES);
      const media = sniffMedia(data);
      if (!media || media.kind !== kind.media) {
        await client.editMessageText(session.chatId, pending.message_id, kind.media === "image" ? "⚠️ Şəkil formatı tanınmadı (JPEG, PNG, WebP)." : "⚠️ Səs formatı tanınmadı.");
        return;
      }
      input = { kind: kind.media, data, media };
      source = kind.source;
    }

    const result = await intakeExpenses(project.id, input, source, { provider: deps.provider });
    const ctx = session.ctx;
    const mine = can(ctx.role, "finance:view") ? result : redactIntakeResult(result);
    // Approvers sending their own receipt get the buttons right away.
    const keyboard = can(ctx.role, "expense:approve") ? approvalKeyboard(result.batchId, panelUrl(deps, "/approvals")) : undefined;
    await client.editMessageText(session.chatId, pending.message_id, submitterSummary(mine, project.name), keyboard);

    const recipients = await listAlertRecipients(ctx.organizationId, ctx.userId);
    await Promise.all(
      recipients.map(async (r) => {
        try {
          if ("fileId" in kind && kind.media === "image") await client.sendPhoto(r.chatId, kind.fileId, `🧾 ${esc(project.name)} · ${esc(ctx.fullName)}`);
          await client.sendMessage(r.chatId, ownerAlert(result, project.name, ctx.fullName), { replyMarkup: approvalKeyboard(result.batchId, panelUrl(deps, "/approvals")) });
        } catch (error) {
          console.error("[telegram] owner alert failed", error);
        }
      }),
    );
  } catch (error) {
    await client.editMessageText(session.chatId, pending.message_id, userMessage(error)).catch(() => undefined);
  }
}

async function onSiteLogPhoto(msg: TgMessage, caption: string | null, session: Session, deps: BotDeps): Promise<void> {
  const { client } = deps;
  const project = await activeProject(session);
  if (!project) {
    await client.sendMessage(session.chatId, NO_ACTIVE_PROJECT);
    return;
  }
  const fileId = msg.photo?.length ? msg.photo.at(-1)!.file_id : msg.document!.file_id;
  const data = await client.downloadFile(fileId, MAX_IMAGE_BYTES);
  const media = sniffMedia(data);
  if (!media || media.kind !== "image") {
    await client.sendMessage(session.chatId, "⚠️ Hesabat üçün şəkil göndərin (JPEG, PNG, WebP).");
    return;
  }
  const parsed = SiteLogInputSchema.parse({ projectId: project.id, summary: (caption ?? "").trim() || "Sahədən şəkil", photoUrls: [] });
  const url = await storeProjectFile(project.id, "site-logs", data, media);
  const log = await createSiteLog({ ...parsed, photoUrls: [url] });
  await client.sendMessage(session.chatId, `✅ Hesabat qeydə alındı (${esc(project.name)}). Direktor təsdiqlədikdən sonra müştəri portalında görünəcək.`, {
    replyTo: msg.message_id,
  });

  const recipients = await listAlertRecipients(session.ctx.organizationId, session.ctx.userId);
  await Promise.all(
    recipients.map((r) =>
      client
        .sendPhoto(r.chatId, fileId, siteLogAlert(project.name, session.ctx.fullName, parsed.summary.slice(0, 700)), { replyMarkup: publishKeyboard(log.id) })
        .catch((error) => console.error("[telegram] site-log alert failed", error)),
    ),
  );
}

async function onRejectReason(batchId: string, text: string, session: Session, deps: BotDeps): Promise<void> {
  const parsed = RejectExpenseSchema.safeParse({ reason: text });
  if (!parsed.success) {
    await deps.client.sendMessage(session.chatId, "⚠️ Səbəb boş və ya çox uzundur.");
    return;
  }
  const result = await rejectBatch(batchId, parsed.data.reason);
  await deps.client.sendMessage(session.chatId, `❌ ${result.count} xərc rədd edildi.`);
  await notifyDecision(session.ctx.organizationId, result.decided, "REJECTED", { userId: session.ctx.userId, fullName: session.ctx.fullName }, parsed.data.reason, deps.client);
}

/* ---------- Inline buttons ---------- */

async function onCallback(cq: TgCallbackQuery, deps: BotDeps): Promise<void> {
  const { client } = deps;
  const answer = (text?: string) => client.answerCallbackQuery(cq.id, text).catch(() => undefined);
  const action = decodeCallback(cq.data);
  const message = cq.message;
  if (!action || !message || message.chat.type !== "private") return void (await answer());

  const session = await sessionFor(deps, cq.from.id, message.chat.id);
  if (!session) {
    await answer("Hesabınız bağlı deyil.");
    return;
  }

  try {
    await runAsUser(session.ctx, async () => {
      const decider = { userId: session.ctx.userId, fullName: session.ctx.fullName };
      const original = esc(message.text ?? message.caption ?? "");
      switch (action.kind) {
        case "project": {
          const project = await setActiveProject(action.id);
          await client.editMessageText(message.chat.id, message.message_id, `📍 Aktiv obyekt: <b>${esc(project.name)}</b>\nİndi qaimə, səs və ya mətn göndərə bilərsiniz.`);
          await answer("Obyekt seçildi");
          return;
        }
        case "approve": {
          const result = await approveBatch(action.batchId);
          await client.editMessageText(message.chat.id, message.message_id, `${original}${decidedSuffix("APPROVED", decider.fullName)}`);
          await answer(`${result.count} xərc təsdiqləndi`);
          await notifyDecision(session.ctx.organizationId, result.decided, "APPROVED", decider, null, client);
          return;
        }
        case "reject": {
          if (!can(session.ctx.role, "expense:approve")) {
            await answer("Bu əməliyyat üçün icazəniz yoxdur.");
            return;
          }
          await client.sendMessage(message.chat.id, rejectPrompt(action.batchId, (message.text ?? message.caption ?? "").split("\n")[1] ?? ""), {
            replyMarkup: { force_reply: true, input_field_placeholder: "Rədd səbəbi" },
          });
          await answer();
          return;
        }
        case "publish": {
          await setSiteLogVisibility(action.logId, true);
          await client.editMessageCaption(message.chat.id, message.message_id, `${original}\n\n👁 <b>Müştəriyə göstərilir</b>`);
          await answer("Müştəri portalında göstərilir");
          return;
        }
      }
    });
  } catch (error) {
    const text = isDalError(error) ? error.messageAz : "Xəta baş verdi.";
    if (!isDalError(error)) console.error("[telegram] callback error", error);
    await answer(text.slice(0, 190));
  }
}
