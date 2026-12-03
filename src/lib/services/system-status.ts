import "server-only";
import { aiEnv, isAiConfigured, serverEnv, storageEnv, telegramEnv } from "@/lib/env";

/**
 * Which integrations are configured, for the /settings status panel and `npm run env:check`.
 * Reports variable NAMES and problems only — never values, keys or tokens.
 */
export type CheckState = "ok" | "warning" | "off" | "error";

export interface StatusCheck {
  id: "app" | "ai" | "storage" | "telegram";
  label: string;
  state: CheckState;
  detail: string;
}

function attempt<T>(fn: () => T): { value: T } | { error: string } {
  try {
    return { value: fn() };
  } catch (error) {
    return { error: error instanceof Error ? error.message.replace(/^Mühit dəyişənləri yanlışdır:\n/, "").trim() : "Yoxlanıla bilmədi." };
  }
}

/**
 * `detailed` (CLI only) adds operator details such as models and bucket names. The web panel is
 * seen by every tenant's owner, so it gets states and actionable hints only.
 */
export function systemStatus({ detailed = false }: { detailed?: boolean } = {}): StatusCheck[] {
  const checks: StatusCheck[] = [];

  const app = attempt(serverEnv);
  if ("error" in app) checks.push({ id: "app", label: "Tətbiq", state: "error", detail: app.error });
  else {
    const https = app.value.NEXT_PUBLIC_APP_URL.startsWith("https://");
    checks.push({
      id: "app",
      label: "Tətbiq ünvanı",
      state: https ? "ok" : app.value.NODE_ENV === "production" ? "error" : "warning",
      detail: https
        ? app.value.NEXT_PUBLIC_APP_URL
        : `${app.value.NEXT_PUBLIC_APP_URL} — https deyil: Telegram webhook və “Paneldə aç” düyməsi işləməyəcək, portal linkləri yalnız bu kompüterdə açılır.`,
    });
  }

  const ai = attempt(aiEnv);
  if ("error" in ai) checks.push({ id: "ai", label: "AI analiz", state: "error", detail: ai.error });
  else {
    const env = ai.value;
    const models = env.AI_PROVIDER === "openai" ? `${env.OPENAI_MODEL} + ${env.OPENAI_TRANSCRIBE_MODEL}` : env.GEMINI_MODEL;
    checks.push(
      isAiConfigured(env)
        ? { id: "ai", label: "AI analiz", state: "ok", detail: detailed ? `${env.AI_PROVIDER === "openai" ? "OpenAI" : "Gemini"} · ${models}` : "Qaimə şəkli, səs və mətn analizi aktivdir." }
        : { id: "ai", label: "AI analiz", state: "off", detail: `${env.AI_PROVIDER === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"} təyin edilməyib — qaimə/səs analizi söndürülüb, xərclər əl ilə daxil edilir.` },
    );
  }

  const storage = attempt(storageEnv);
  if ("error" in storage) checks.push({ id: "storage", label: "Fayl saxlanması", state: "error", detail: storage.error });
  else {
    const env = storage.value;
    checks.push(
      env.STORAGE_PROVIDER === "s3"
        ? { id: "storage", label: "Fayl saxlanması", state: "ok", detail: detailed ? `S3 · ${env.S3_BUCKET}${env.S3_ENDPOINT ? ` · ${new URL(env.S3_ENDPOINT).host}` : ""}` : "Bulud yaddaşı (S3) — fayllar məxfi saxlanılır." }
        : { id: "storage", label: "Fayl saxlanması", state: detailed ? "warning" : "ok", detail: !detailed ? "Fayllar serverdə məxfi saxlanılır." : `Lokal qovluq “${env.LOCAL_STORAGE_DIR}” — bir serverdə işləyir; bir neçə server və ya konteyner üçün S3 seçin və qovluğu ehtiyat nüsxəyə daxil edin.` },
    );
  }

  const telegram = attempt(telegramEnv);
  if ("error" in telegram) checks.push({ id: "telegram", label: "Telegram (ümumi bot)", state: "error", detail: telegram.error });
  else
    checks.push(
      telegram.value.TELEGRAM_BOT_TOKEN
        ? { id: "telegram", label: "Telegram (ümumi bot)", state: "ok", detail: "Token və webhook secret təyin edilib. Webhook-u “npm run telegram:set-webhook” ilə qeydiyyatdan keçirin." }
        : { id: "telegram", label: "Telegram (ümumi bot)", state: "off", detail: "TELEGRAM_BOT_TOKEN təyin edilməyib. Şirkət öz botunu Tənzimləmələr bölməsində qoşa bilər." },
    );

  return checks;
}
