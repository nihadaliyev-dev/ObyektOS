import { createHash } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { claimTelegramUpdate, resolveBotBySecret } from "@/lib/dal/telegram";
import { serverEnv } from "@/lib/env";
import { TelegramClient, type TgUpdate } from "@/lib/telegram/api";
import { handleUpdate } from "@/lib/telegram/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Prorab Bot webhook (spec §7). Telegram signs every delivery with the secret_token we registered;
 * the header alone identifies which bot (global or an organization's own) the update belongs to.
 * We answer 200 at once and process after the response, so slow AI calls never trigger redelivery.
 */
export async function POST(request: NextRequest) {
  const bot = await resolveBotBySecret(request.headers.get("x-telegram-bot-api-secret-token"));
  if (!bot) return NextResponse.json({ ok: false }, { status: 401 });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return NextResponse.json({ ok: false }, { status: 413 });

  let update: TgUpdate;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ ok: false }, { status: 413 });
    update = JSON.parse(raw) as TgUpdate;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!Number.isSafeInteger(update?.update_id) || update.update_id < 0) return NextResponse.json({ ok: true });

  const botKey = createHash("sha256").update(bot.token).digest("hex").slice(0, 16);
  if (!(await claimTelegramUpdate(botKey, update.update_id))) return NextResponse.json({ ok: true });

  after(async () => {
    try {
      await handleUpdate(update, { client: new TelegramClient(bot.token), bot, appUrl: serverEnv().NEXT_PUBLIC_APP_URL });
    } catch (error) {
      console.error("[telegram] update failed", error);
    }
  });
  return NextResponse.json({ ok: true });
}
