import "server-only";
import { z } from "zod";

/**
 * Validated server environment. Parsed lazily (on first access) so that `next build`
 * does not fail on routes that never touch a given variable. AI and storage settings are
 * validated separately: a missing AI key must disable the AI uploader, not the whole app.
 */
const ServerEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, { error: "DATABASE_URL təyin edilməyib." }),
  JWT_SECRET: z
    .string()
    .min(32, { error: "JWT_SECRET ən azı 32 simvol olmalıdır." })
    .refine((v) => !v.startsWith("replace-with"), { error: "JWT_SECRET hələ .env.example nümunəsidir — təsadüfi dəyər yaradın." }),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalString = z.preprocess(blankToUndefined, z.string().optional());

const AiEnvSchema = z.object({
  AI_PROVIDER: z.preprocess(blankToUndefined, z.enum(["openai", "gemini"]).default("openai")),
  OPENAI_API_KEY: optionalString,
  /** Vision + text extraction model. gpt-4o reads handwriting noticeably better than -mini. */
  OPENAI_MODEL: z.preprocess(blankToUndefined, z.string().default("gpt-4o")),
  OPENAI_TRANSCRIBE_MODEL: z.preprocess(blankToUndefined, z.string().default("whisper-1")),
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.preprocess(blankToUndefined, z.string().default("gemini-2.5-flash")),
});

export type AiEnv = z.infer<typeof AiEnvSchema>;

const StorageEnvSchema = z
  .object({
    STORAGE_PROVIDER: z.preprocess(blankToUndefined, z.enum(["local", "s3"]).default("local")),
    /** Root folder for local storage; kept outside `public/` so files are only reachable through the auth-checked route. */
    LOCAL_STORAGE_DIR: z.preprocess(blankToUndefined, z.string().default("storage")),
    S3_BUCKET: optionalString,
    S3_REGION: z.preprocess(blankToUndefined, z.string().default("auto")),
    S3_ENDPOINT: z.preprocess(blankToUndefined, z.url().optional()),
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,
    /** Set by Vercel. Its functions have a read-only, per-instance filesystem, so local storage cannot work there. */
    VERCEL: optionalString,
  })
  .superRefine((env, ctx) => {
    if (env.VERCEL && env.STORAGE_PROVIDER !== "s3") {
      ctx.addIssue({ code: "custom", path: ["STORAGE_PROVIDER"], message: "Vercel-də fayllar serverdə saxlanıla bilməz — STORAGE_PROVIDER=s3 təyin edin (Cloudflare R2, AWS S3 və s.)." });
      return;
    }
    if (env.STORAGE_PROVIDER !== "s3") return;
    for (const key of ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: `STORAGE_PROVIDER=s3 üçün ${key} tələb olunur.` });
    }
  });

export type StorageEnv = z.infer<typeof StorageEnvSchema>;

/** Telegram secret-token header: 1–256 chars of A–Z, a–z, 0–9, _ and -. */
const TELEGRAM_SECRET = /^[A-Za-z0-9_-]{16,256}$/;

const TelegramEnvSchema = z
  .object({
    /** Shared fallback bot for organizations that have not connected their own bot in /settings. */
    TELEGRAM_BOT_TOKEN: optionalString,
    TELEGRAM_WEBHOOK_SECRET: z.preprocess(blankToUndefined, z.string().regex(TELEGRAM_SECRET, { error: "TELEGRAM_WEBHOOK_SECRET: 16–256 simvol (A-Z, a-z, 0-9, _ -)." }).optional()),
  })
  .superRefine((env, ctx) => {
    if (env.TELEGRAM_BOT_TOKEN && !env.TELEGRAM_WEBHOOK_SECRET) {
      ctx.addIssue({ code: "custom", path: ["TELEGRAM_WEBHOOK_SECRET"], message: "TELEGRAM_BOT_TOKEN üçün TELEGRAM_WEBHOOK_SECRET tələb olunur." });
    }
  });

export type TelegramEnv = z.infer<typeof TelegramEnvSchema>;

function parseOrThrow<T>(schema: z.ZodType<T>, source: Record<string, unknown>): T {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Mühit dəyişənləri yanlışdır:\n${issues}`);
  }
  return parsed.data;
}

let cached: ServerEnv | null = null;
let cachedAi: AiEnv | null = null;
let cachedStorage: StorageEnv | null = null;
let cachedTelegram: TelegramEnv | null = null;

export function serverEnv(): ServerEnv {
  cached ??= parseOrThrow(ServerEnvSchema, process.env);
  return cached;
}

export function aiEnv(): AiEnv {
  cachedAi ??= parseOrThrow(AiEnvSchema, process.env);
  return cachedAi;
}

export function storageEnv(): StorageEnv {
  cachedStorage ??= parseOrThrow(StorageEnvSchema, process.env);
  return cachedStorage;
}

export function telegramEnv(): TelegramEnv {
  cachedTelegram ??= parseOrThrow(TelegramEnvSchema, process.env);
  return cachedTelegram;
}

/** True when the selected AI provider has an API key. Drives whether the AI uploader is offered. */
export function isAiConfigured(env: AiEnv = aiEnv()): boolean {
  return env.AI_PROVIDER === "openai" ? Boolean(env.OPENAI_API_KEY) : Boolean(env.GEMINI_API_KEY);
}
