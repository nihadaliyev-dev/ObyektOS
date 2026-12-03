/**
 * Minimal Telegram Bot API client over `fetch` (no SDK). Only the methods the Prorab bot uses.
 * The token appears only in request URLs, never in errors or logs.
 */

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface TgUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  username?: string;
}

export interface TgPhotoSize {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  file_size?: number;
}

export interface TgMessage {
  message_id: number;
  from?: TgUser;
  chat: { id: number; type: string };
  date: number;
  text?: string;
  caption?: string;
  photo?: TgPhotoSize[];
  voice?: { file_id: string; duration: number; mime_type?: string; file_size?: number };
  audio?: { file_id: string; duration: number; mime_type?: string; file_size?: number };
  document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
  reply_to_message?: TgMessage;
}

export interface TgCallbackQuery {
  id: string;
  from: TgUser;
  message?: TgMessage;
  data?: string;
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallbackQuery;
}

export type InlineButton = { text: string; callback_data: string } | { text: string; url: string };

export interface SendOptions {
  replyMarkup?: { inline_keyboard: InlineButton[][] } | { force_reply: true; input_field_placeholder?: string; selective?: boolean };
  replyTo?: number;
}

export class TelegramApiError extends Error {
  constructor(
    readonly method: string,
    readonly status: number,
    readonly description: string,
  ) {
    super(`Telegram ${method} failed (${status}): ${description}`);
    this.name = "TelegramApiError";
  }
}

const TIMEOUT_MS = 20_000;

export class TelegramClient {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly baseUrl = "https://api.telegram.org",
  ) {}

  private async call<T>(method: string, body?: Record<string, unknown> | FormData): Promise<T> {
    const isForm = body instanceof FormData;
    const res = await this.fetchImpl(`${this.baseUrl}/bot${this.token}/${method}`, {
      method: "POST",
      headers: isForm || !body ? undefined : { "content-type": "application/json" },
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    if (!res.ok || !json.ok) throw new TelegramApiError(method, res.status, json.description ?? "unknown error");
    return json.result as T;
  }

  getMe() {
    return this.call<TgUser & { username: string }>("getMe");
  }

  setWebhook(url: string, secretToken: string) {
    return this.call<boolean>("setWebhook", { url, secret_token: secretToken, allowed_updates: ["message", "callback_query"], drop_pending_updates: false });
  }

  deleteWebhook() {
    return this.call<boolean>("deleteWebhook", { drop_pending_updates: false });
  }

  getWebhookInfo() {
    return this.call<{ url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }>("getWebhookInfo");
  }

  getUpdates(offset: number, timeoutSeconds: number) {
    return this.call<TgUpdate[]>("getUpdates", { offset, timeout: timeoutSeconds, allowed_updates: ["message", "callback_query"] });
  }

  sendMessage(chatId: number | string, html: string, options: SendOptions = {}) {
    return this.call<TgMessage>("sendMessage", {
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: options.replyMarkup,
      reply_parameters: options.replyTo ? { message_id: options.replyTo, allow_sending_without_reply: true } : undefined,
    });
  }

  /** Re-sends a photo the bot has already seen by its file_id (no re-upload). */
  sendPhoto(chatId: number | string, photoFileId: string, captionHtml: string, options: SendOptions = {}) {
    return this.call<TgMessage>("sendPhoto", { chat_id: chatId, photo: photoFileId, caption: captionHtml, parse_mode: "HTML", reply_markup: options.replyMarkup });
  }

  editMessageText(chatId: number | string, messageId: number, html: string, replyMarkup?: { inline_keyboard: InlineButton[][] }) {
    return this.call<TgMessage | true>("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: replyMarkup ?? { inline_keyboard: [] },
    });
  }

  editMessageCaption(chatId: number | string, messageId: number, captionHtml: string) {
    return this.call<TgMessage | true>("editMessageCaption", { chat_id: chatId, message_id: messageId, caption: captionHtml, parse_mode: "HTML", reply_markup: { inline_keyboard: [] } });
  }

  answerCallbackQuery(callbackQueryId: string, text?: string) {
    return this.call<boolean>("answerCallbackQuery", { callback_query_id: callbackQueryId, text });
  }

  /** Downloads a file by id, refusing anything larger than `maxBytes` (Bot API serves up to 20 MB). */
  async downloadFile(fileId: string, maxBytes: number): Promise<Buffer> {
    const file = await this.call<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
    if (!file.file_path) throw new TelegramApiError("getFile", 200, "no file_path");
    if (file.file_size && file.file_size > maxBytes) throw new TelegramApiError("getFile", 413, "file too large");
    const res = await this.fetchImpl(`${this.baseUrl}/file/bot${this.token}/${file.file_path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new TelegramApiError("downloadFile", res.status, "download failed");
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > maxBytes) throw new TelegramApiError("downloadFile", 413, "file too large");
    return data;
  }
}
