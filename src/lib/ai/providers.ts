/**
 * Multimodal provider adapters over plain `fetch` (no SDKs). Each adapter does two things:
 *   extract()    — image or text → JSON matching the receipt schema (structured output)
 *   transcribe() — audio → text (Azerbaijani, domain vocabulary hint)
 * Results are untrusted: the caller validates with Zod and post-processes deterministically.
 */
import { geminiResponseSchema, openAiResponseSchema } from "./schemas";

export interface ExtractRequest {
  systemPrompt: string;
  userText: string;
  image?: { data: Buffer; mime: string };
}

export interface AudioInput {
  data: Buffer;
  mime: string;
  ext: string;
}

export interface AiProvider {
  readonly name: "openai" | "gemini";
  extract(req: ExtractRequest): Promise<unknown>;
  transcribe(audio: AudioInput, vocabularyPrompt: string): Promise<string>;
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Provider failure with an Azerbaijani message that is safe to show (never contains keys or raw bodies). */
export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly messageAz: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}

const TIMEOUT_MS = 60_000;

function errorForStatus(provider: string, status: number): AiProviderError {
  if (status === 401 || status === 403) {
    return new AiProviderError(`${provider} auth failed (${status})`, "AI xidmətinin açarı yanlışdır və ya icazəsi yoxdur. Administratora müraciət edin.", status);
  }
  if (status === 429) return new AiProviderError(`${provider} rate limited`, "AI xidməti hazırda məşğuldur. Bir dəqiqə sonra yenidən cəhd edin.", status);
  if (status === 400 || status === 413 || status === 415) {
    return new AiProviderError(`${provider} rejected the input (${status})`, "AI bu faylı emal edə bilmədi. Başqa şəkil/səs göndərin və ya xərci əl ilə daxil edin.", status);
  }
  return new AiProviderError(`${provider} error ${status}`, "AI xidməti cavab vermədi. Bir az sonra yenidən cəhd edin.", status);
}

async function call(provider: string, fetchImpl: FetchLike, url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    const timedOut = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new AiProviderError(
      `${provider} request failed: ${timedOut ? "timeout" : String(error)}`,
      timedOut ? "AI xidməti vaxtında cavab vermədi. Yenidən cəhd edin." : "AI xidmətinə qoşulmaq alınmadı.",
    );
  }
  if (!res.ok) {
    // Log the provider's message for operators; it never reaches the user.
    const body = await res.text().catch(() => "");
    console.error(`[ai] ${provider} HTTP ${res.status}: ${body.slice(0, 500)}`);
    throw errorForStatus(provider, res.status);
  }
  return res;
}

function parseJson(provider: string, text: string | undefined | null): unknown {
  if (!text) throw new AiProviderError(`${provider} returned no content`, "AI qaiməni oxuya bilmədi. Daha aydın şəkil göndərin və ya xərci əl ilə daxil edin.");
  try {
    return JSON.parse(text);
  } catch {
    throw new AiProviderError(`${provider} returned invalid JSON`, "AI qaiməni oxuya bilmədi. Daha aydın şəkil göndərin və ya xərci əl ilə daxil edin.");
  }
}

/* ---------- OpenAI ---------- */

export class OpenAiProvider implements AiProvider {
  readonly name = "openai" as const;

  constructor(
    private readonly apiKey: string,
    private readonly models: { extract: string; transcribe: string },
    private readonly fetchImpl: FetchLike = fetch,
    private readonly baseUrl = "https://api.openai.com/v1",
  ) {}

  async extract(req: ExtractRequest): Promise<unknown> {
    const userContent: unknown[] = [{ type: "text", text: req.userText }];
    if (req.image) {
      userContent.push({ type: "image_url", image_url: { url: `data:${req.image.mime};base64,${req.image.data.toString("base64")}`, detail: "high" } });
    }
    const res = await call("openai", this.fetchImpl, `${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: this.models.extract,
        temperature: 0,
        response_format: { type: "json_schema", json_schema: { name: "receipt_extraction", strict: true, schema: openAiResponseSchema } },
        messages: [
          { role: "system", content: req.systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
    });
    const json = (await res.json()) as { choices?: { message?: { content?: string | null; refusal?: string | null } }[] };
    const message = json.choices?.[0]?.message;
    if (message?.refusal) throw new AiProviderError("openai refused", "AI bu məzmunu emal etməkdən imtina etdi. Xərci əl ilə daxil edin.");
    return parseJson("openai", message?.content);
  }

  async transcribe(audio: AudioInput, vocabularyPrompt: string): Promise<string> {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(audio.data)], { type: audio.mime }), `voice.${audio.ext}`);
    form.append("model", this.models.transcribe);
    form.append("language", "az");
    form.append("prompt", vocabularyPrompt);
    form.append("response_format", "json");
    const res = await call("openai", this.fetchImpl, `${this.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}` },
      body: form,
    });
    const json = (await res.json()) as { text?: string };
    return (json.text ?? "").trim();
  }
}

/* ---------- Gemini ---------- */

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

const geminiText = (json: GeminiResponse) =>
  json.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();

export class GeminiProvider implements AiProvider {
  readonly name = "gemini" as const;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly baseUrl = "https://generativelanguage.googleapis.com/v1beta",
  ) {}

  private async generate(body: unknown): Promise<GeminiResponse> {
    const res = await call("gemini", this.fetchImpl, `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": this.apiKey, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as GeminiResponse;
    if (json.promptFeedback?.blockReason) {
      throw new AiProviderError(`gemini blocked: ${json.promptFeedback.blockReason}`, "AI bu məzmunu emal etməkdən imtina etdi. Xərci əl ilə daxil edin.");
    }
    return json;
  }

  async extract(req: ExtractRequest): Promise<unknown> {
    const parts: unknown[] = [{ text: req.userText }];
    if (req.image) parts.push({ inline_data: { mime_type: req.image.mime, data: req.image.data.toString("base64") } });
    const json = await this.generate({
      systemInstruction: { parts: [{ text: req.systemPrompt }] },
      contents: [{ role: "user", parts }],
      generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: geminiResponseSchema },
    });
    return parseJson("gemini", geminiText(json));
  }

  async transcribe(audio: AudioInput, vocabularyPrompt: string): Promise<string> {
    const json = await this.generate({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Bu səsli mesajı Azərbaycan dilində sözbəsöz yazıya köçür (rəqəmləri rəqəm kimi yaz). Yalnız mətni qaytar, şərh yazma. Lüğət: ${vocabularyPrompt}`,
            },
            { inline_data: { mime_type: audio.mime, data: audio.data.toString("base64") } },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    });
    return geminiText(json) ?? "";
  }
}
