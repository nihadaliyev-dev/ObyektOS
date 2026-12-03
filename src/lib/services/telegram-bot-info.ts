import "server-only";
import { createHash } from "node:crypto";
import { TelegramClient } from "@/lib/telegram/api";

/**
 * Bot @username for t.me deep links. Looked up with getMe once per token and process (usernames
 * practically never change); failures are not cached so a transient outage heals by itself.
 */
const cache = new Map<string, string>();

export async function botUsername(token: string, client: TelegramClient = new TelegramClient(token)): Promise<string | null> {
  const key = createHash("sha256").update(token).digest("hex");
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const me = await client.getMe();
    cache.set(key, me.username);
    return me.username;
  } catch (error) {
    console.error("[telegram] getMe failed", error);
    return null;
  }
}

export const telegramDeepLink = (username: string, code: string) => `https://t.me/${encodeURIComponent(username)}?start=${encodeURIComponent(code)}`;
