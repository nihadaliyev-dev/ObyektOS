#!/usr/bin/env node
/**
 * Global Prorab Bot helper (the bot configured by TELEGRAM_BOT_TOKEN / TELEGRAM_WEBHOOK_SECRET).
 *
 *   node scripts/telegram.mjs set-webhook   Registers https://<NEXT_PUBLIC_APP_URL>/api/webhooks/telegram (production).
 *   node scripts/telegram.mjs info          Shows the bot and its current webhook.
 *   node scripts/telegram.mjs poll [url]    Local development without a public https URL: removes the webhook,
 *                                           long-polls getUpdates and forwards every update to the local webhook
 *                                           route with the secret header — exactly what Telegram would send.
 *                                           Default url: http://localhost:3000/api/webhooks/telegram
 *
 * Organizations' own bots are connected from /settings and always use the webhook.
 */
try {
  process.loadEnvFile(".env");
} catch {
  // no .env file — rely on the real environment
}

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
if (!token || !secret) {
  console.error("TELEGRAM_BOT_TOKEN və TELEGRAM_WEBHOOK_SECRET təyin edilməlidir (.env).");
  process.exit(1);
}

const ALLOWED = ["message", "callback_query"];

async function api(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(65_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(`${method}: ${json.description ?? res.status}`);
  return json.result;
}

async function info() {
  const me = await api("getMe");
  const hook = await api("getWebhookInfo");
  console.log(`Bot: @${me.username} (id ${me.id})`);
  console.log(`Webhook: ${hook.url || "(yoxdur)"} · gözləyən: ${hook.pending_update_count}${hook.last_error_message ? ` · son xəta: ${hook.last_error_message}` : ""}`);
}

async function setWebhook() {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  if (!base.startsWith("https://")) {
    console.error(`NEXT_PUBLIC_APP_URL https olmalıdır (indi: "${base || "boş"}"). Lokal mühitdə "poll" rejimindən istifadə edin.`);
    process.exit(1);
  }
  const url = `${base}/api/webhooks/telegram`;
  await api("setWebhook", { url, secret_token: secret, allowed_updates: ALLOWED });
  console.log(`Webhook qeydə alındı: ${url}`);
  await info();
}

async function poll(target) {
  await api("deleteWebhook", { drop_pending_updates: false });
  const me = await api("getMe");
  console.log(`@${me.username} → ${target}  (dayandırmaq üçün Ctrl+C; production-da sonra "set-webhook" işlədin)`);
  let offset = 0;
  let stopping = false;
  process.on("SIGINT", () => {
    stopping = true;
    console.log("\nDayandırılır...");
    process.exit(0);
  });
  while (!stopping) {
    let updates;
    try {
      updates = await api("getUpdates", { offset, timeout: 50, allowed_updates: ALLOWED });
    } catch (error) {
      console.error(String(error));
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    for (const update of updates) {
      offset = update.update_id + 1;
      const kind = update.message ? (update.message.text?.slice(0, 40) ?? Object.keys(update.message).find((k) => ["photo", "voice", "audio", "document"].includes(k)) ?? "message") : `callback ${update.callback_query?.data}`;
      try {
        const res = await fetch(target, {
          method: "POST",
          headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
          body: JSON.stringify(update),
        });
        console.log(`#${update.update_id} ${kind} → ${res.status}`);
      } catch (error) {
        console.error(`#${update.update_id} ötürülmədi: ${error.message} (server işləyir?)`);
      }
    }
  }
}

const [command = "info", arg] = process.argv.slice(2);
const run = { info, "set-webhook": setWebhook, poll: () => poll(arg ?? "http://localhost:3000/api/webhooks/telegram") }[command];
if (!run) {
  console.error("İstifadə: node scripts/telegram.mjs [info|set-webhook|poll [url]]");
  process.exit(1);
}
run().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
