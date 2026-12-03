import "server-only";
import { aiEnv, isAiConfigured } from "@/lib/env";
import { AiProviderError, GeminiProvider, OpenAiProvider, type AiProvider } from "./providers";

/** The provider selected by `AI_PROVIDER`, or a user-facing error when its key is missing. */
export function getAiProvider(): AiProvider {
  const env = aiEnv();
  if (!isAiConfigured(env)) {
    throw new AiProviderError(
      `AI provider ${env.AI_PROVIDER} has no API key`,
      "AI analiz qurulmayıb (API açarı təyin edilməyib). Xərci əl ilə daxil edin və ya administratora müraciət edin.",
    );
  }
  return env.AI_PROVIDER === "openai"
    ? new OpenAiProvider(env.OPENAI_API_KEY!, { extract: env.OPENAI_MODEL, transcribe: env.OPENAI_TRANSCRIBE_MODEL })
    : new GeminiProvider(env.GEMINI_API_KEY!, env.GEMINI_MODEL);
}

export function aiStatus(): { configured: boolean; provider: "openai" | "gemini" } {
  const env = aiEnv();
  return { configured: isAiConfigured(env), provider: env.AI_PROVIDER };
}
