/**
 * Vision OCR + voice transcription + estimate auto-matching (spec §6).
 *
 *   image ─────────────► provider.extract(image) ─┐
 *   audio ─► transcribe ─► provider.extract(text) ─┼─► Zod gate ─► normalizeExtraction() ─► lines
 *   text  ─────────────► provider.extract(text) ──┘
 *
 * The provider is injected, so this module is pure orchestration and testable without network.
 */
import { normalizeExtraction, ExtractionRejectedError, type MatchCandidate, type NormalizedExtraction } from "./normalize";
import { buildSystemPrompt, TRANSCRIBE_PROMPT, userInstruction, type PromptEstimateItem } from "./prompt";
import { AiProviderError, type AiProvider, type AudioInput } from "./providers";
import { ReceiptExtractionSchema } from "./schemas";

export type ExtractionInput =
  | { kind: "image"; image: { data: Buffer; mime: string } }
  | { kind: "audio"; audio: AudioInput }
  | { kind: "text"; text: string };

export interface ExtractionOutput {
  provider: AiProvider["name"];
  /** Voice transcript or the submitted text; null for photos. */
  sourceText: string | null;
  extraction: NormalizedExtraction;
}

export const MIN_TEXT_LENGTH = 3;
export const MAX_TEXT_LENGTH = 2000;

const UNREADABLE = "AI qaiməni oxuya bilmədi. Daha aydın şəkil göndərin və ya xərci əl ilə daxil edin.";

export async function extractExpenses(
  input: ExtractionInput,
  estimateItems: readonly (PromptEstimateItem & MatchCandidate)[],
  provider: AiProvider,
  now = new Date(),
): Promise<ExtractionOutput> {
  let sourceText: string | null = null;

  if (input.kind === "audio") {
    sourceText = (await provider.transcribe(input.audio, TRANSCRIBE_PROMPT)).trim();
    if (sourceText.length < MIN_TEXT_LENGTH) {
      throw new AiProviderError("empty transcript", "Səsli mesajda nitq tanınmadı. Daha aydın danışıb yenidən yazın.");
    }
  } else if (input.kind === "text") {
    sourceText = input.text.trim();
    if (sourceText.length < MIN_TEXT_LENGTH || sourceText.length > MAX_TEXT_LENGTH) {
      throw new AiProviderError("text length", `Mətn ${MIN_TEXT_LENGTH}–${MAX_TEXT_LENGTH} simvol olmalıdır.`);
    }
  }

  const raw = await provider.extract({
    systemPrompt: buildSystemPrompt(estimateItems),
    userText: input.kind === "image" ? userInstruction("image") : userInstruction("text", sourceText ?? ""),
    image: input.kind === "image" ? input.image : undefined,
  });

  const parsed = ReceiptExtractionSchema.safeParse(raw);
  if (!parsed.success) {
    const noItems = typeof raw === "object" && raw !== null && Array.isArray((raw as { items?: unknown }).items) && (raw as { items: unknown[] }).items.length === 0;
    if (noItems) throw new AiProviderError("no items", "Göndərilən məlumatda xərc sətri tapılmadı.");
    console.error("[ai] extraction failed schema validation", parsed.error.issues.slice(0, 5));
    throw new AiProviderError("schema mismatch", UNREADABLE);
  }

  try {
    return { provider: provider.name, sourceText, extraction: normalizeExtraction(parsed.data, estimateItems, now) };
  } catch (error) {
    if (error instanceof ExtractionRejectedError) throw new AiProviderError("rejected by guards", error.messageAz);
    throw error;
  }
}
