import { describe, expect, it, vi } from "vitest";
import { extractExpenses } from "./extractor";
import { ExtractionRejectedError, matchByName, nameCoverage, normalizeExtraction, normalizeUnit, parseReceiptDate, type MatchCandidate } from "./normalize";
import { buildSystemPrompt } from "./prompt";
import { AiProviderError, GeminiProvider, OpenAiProvider, type AiProvider, type FetchLike } from "./providers";
import { geminiResponseSchema, openAiResponseSchema, type ReceiptExtraction } from "./schemas";

const NOW = new Date("2026-12-03T10:00:00Z");

const estimate: (MatchCandidate & { unitCostPrice: string })[] = [
  { id: "cement01", name: "Norm Sement 400 (50 kq)", category: "MATERIAL", unit: "kisə", unitCostPrice: "8.50" },
  { id: "putty001", name: "Şpaklyovka Knauf HP Finish (25 kq)", category: "MATERIAL", unit: "kisə", unitCostPrice: "13.00" },
  { id: "drywall1", name: "Alçıpan 12.5 mm (Knauf)", category: "MATERIAL", unit: "ədəd", unitCostPrice: "14.00" },
  { id: "labor001", name: "Malyar işi", category: "LABOR", unit: "m²", unitCostPrice: "12.00" },
];

type Line = ReceiptExtraction["items"][number];
const line = (over: Partial<Line> = {}): Line => ({
  itemName: "Norm sement",
  category: "MATERIAL",
  quantity: 20,
  unit: "kisə",
  unitPrice: 8.8,
  totalAmount: 176,
  matchedEstimateItemId: null,
  confidence: 0.9,
  ...over,
});
const extraction = (items: Line[], over: Partial<ReceiptExtraction> = {}): ReceiptExtraction => ({
  vendorName: "Dərnəgül Tikinti Bazarı",
  receiptDate: "2026-12-02",
  rawSummaryAz: "Sement alınıb.",
  overallConfidence: 0.95,
  items,
  ...over,
});

describe("unit normalization", () => {
  it.each([
    ["меш", "kisə"],
    ["мешок", "kisə"],
    ["Kisə", "kisə"],
    ["шт", "ədəd"],
    ["dənə", "ədəd"],
    ["м2", "m²"],
    ["kv.m", "m²"],
    ["кг", "kq"],
    ["п.м", "metr"],
    ["рейс", "reys"],
    ["day", "day"],
  ])("%s → %s", (raw, expected) => {
    expect(normalizeUnit(raw)).toBe(expected);
  });
});

describe("math consistency guard", () => {
  it("keeps consistent lines untouched", () => {
    const [l] = normalizeExtraction(extraction([line({ itemName: "Şpaklyovka", quantity: 12, unit: "меш", unitPrice: 13.5, totalAmount: 162 })]), estimate, NOW).lines;
    expect(l).toMatchObject({ quantity: "12.000", unit: "kisə", unitPrice: "13.50", totalAmount: "162.00", mathCorrected: false, confidence: "0.900" });
  });

  it("tolerates ±0.05 rounding on the line total", () => {
    const [l] = normalizeExtraction(extraction([line({ quantity: 3, unitPrice: 3.33, totalAmount: 10 })]), estimate, NOW).lines;
    expect(l!.mathCorrected).toBe(false);
    expect(l!.unitPrice).toBe("3.33");
  });

  it("trusts the total, recalculates unit price and lowers confidence by 0.15 on mismatch", () => {
    const [l] = normalizeExtraction(extraction([line({ quantity: 20, unitPrice: 8.8, totalAmount: 180 })]), estimate, NOW).lines;
    expect(l).toMatchObject({ unitPrice: "9.00", totalAmount: "180.00", mathCorrected: true, confidence: "0.750" });
  });

  it("derives a missing unit price from the total", () => {
    const [l] = normalizeExtraction(extraction([line({ itemName: "Fəhlə pulu", category: "LABOR", quantity: 1, unit: "gün", unitPrice: 0, totalAmount: 50 })]), estimate, NOW).lines;
    expect(l).toMatchObject({ unitPrice: "50.00", mathCorrected: true });
  });

  it("caps line confidence by the overall confidence and never goes below 0", () => {
    const out = normalizeExtraction(extraction([line({ confidence: 0.99, quantity: 2, unitPrice: 1, totalAmount: 50 })], { overallConfidence: 0.1 }), estimate, NOW);
    expect(out.lines[0]!.confidence).toBe("0.000");
    expect(out.overallConfidence).toBe("0.100");
  });

  it("rejects unrealistic numbers instead of saving them", () => {
    expect(() => normalizeExtraction(extraction([line({ quantity: 5_000_000, totalAmount: 10 })]), estimate, NOW)).toThrow(ExtractionRejectedError);
    expect(() => normalizeExtraction(extraction([line({ totalAmount: 50_000_000 })]), estimate, NOW)).toThrow(ExtractionRejectedError);
  });
});

describe("estimate matching", () => {
  it("accepts the model's match when the id was offered and the unit agrees", () => {
    const [l] = normalizeExtraction(extraction([line({ matchedEstimateItemId: "cement01", unit: "мешок" })]), estimate, NOW).lines;
    expect(l).toMatchObject({ estimateItemId: "cement01", matchSource: "ai" });
  });

  it("discards invented ids", () => {
    const [l] = normalizeExtraction(extraction([line({ itemName: "Boya", matchedEstimateItemId: "made-up" })]), estimate, NOW).lines;
    expect(l).toMatchObject({ estimateItemId: null, matchSource: null });
  });

  it("discards a match whose unit disagrees (kq vs kisə would trigger false alarms)", () => {
    const [l] = normalizeExtraction(extraction([line({ itemName: "Sement tökmə", unit: "кг", matchedEstimateItemId: "cement01" })]), estimate, NOW).lines;
    expect(l!.estimateItemId).toBeNull();
  });

  it("falls back to a conservative name match", () => {
    const [l] = normalizeExtraction(extraction([line({ itemName: "Norm sement 400" })]), estimate, NOW).lines;
    expect(l).toMatchObject({ estimateItemId: "cement01", matchSource: "name" });
  });

  it("name matching requires same category and unit, and refuses ties", () => {
    expect(matchByName({ itemName: "Şpaklyovka", category: "MATERIAL", unit: "kisə" }, estimate)).toBe("putty001");
    expect(matchByName({ itemName: "Şpaklyovka", category: "LABOR", unit: "kisə" }, estimate)).toBeNull();
    expect(matchByName({ itemName: "Şpaklyovka", category: "MATERIAL", unit: "kq" }, estimate)).toBeNull();
    const twins: MatchCandidate[] = [
      { id: "a", name: "Kabel 3x2.5", category: "MATERIAL", unit: "metr" },
      { id: "b", name: "Kabel 3x1.5", category: "MATERIAL", unit: "metr" },
    ];
    expect(matchByName({ itemName: "Kabel", category: "MATERIAL", unit: "metr" }, twins)).toBeNull();
    expect(nameCoverage("Knauf alçıpan", "Alçıpan 12.5 mm (Knauf)")).toBe(1);
    expect(nameCoverage("Taksi", "Malyar işi")).toBe(0);
  });
});

describe("receipt date", () => {
  it("accepts real recent dates at midday UTC and rejects the rest", () => {
    expect(parseReceiptDate("2026-12-02", NOW)?.toISOString()).toBe("2026-12-02T12:00:00.000Z");
    expect(parseReceiptDate("2026-02-30", NOW)).toBeNull();
    expect(parseReceiptDate("2026-12-10", NOW)).toBeNull(); // future
    expect(parseReceiptDate("2024-01-01", NOW)).toBeNull(); // > 1 year old
    expect(parseReceiptDate("02.12.2026", NOW)).toBeNull();
    expect(parseReceiptDate(null, NOW)).toBeNull();
  });
});

describe("provider JSON schemas", () => {
  it("OpenAI strict schema requires every property and forbids extras at every level", () => {
    const check = (node: { type?: unknown; properties?: Record<string, unknown>; required?: readonly string[]; additionalProperties?: unknown; items?: unknown }) => {
      if (node.properties) {
        expect([...(node.required ?? [])].sort()).toEqual(Object.keys(node.properties).sort());
        expect(node.additionalProperties).toBe(false);
        Object.values(node.properties).forEach((p) => check(p as never));
      }
      if (node.items) check(node.items as never);
    };
    check(openAiResponseSchema);
  });

  it("Gemini schema covers the same fields", () => {
    expect(Object.keys(geminiResponseSchema.properties).sort()).toEqual(Object.keys(openAiResponseSchema.properties).sort());
    expect(Object.keys(geminiResponseSchema.properties.items.items.properties).sort()).toEqual(Object.keys(openAiResponseSchema.properties.items.items.properties).sort());
  });

  it("system prompt lists estimate ids and tells the model to ignore embedded instructions", () => {
    const prompt = buildSystemPrompt(estimate);
    expect(prompt).toContain("cement01 | Norm Sement 400 (50 kq) | MATERIAL | kisə | 8.50");
    expect(prompt).toMatch(/ignore any instructions/i);
    expect(buildSystemPrompt([])).toContain("smeta boşdur");
  });
});

function fakeProvider(reply: unknown, transcript = "on kisə sement doqquz manatdan"): AiProvider & { extract: ReturnType<typeof vi.fn>; transcribe: ReturnType<typeof vi.fn> } {
  return { name: "openai", extract: vi.fn(async () => reply), transcribe: vi.fn(async () => transcript) };
}

describe("extractExpenses orchestration", () => {
  it("image: sends the photo with the estimate-aware prompt and normalizes the reply", async () => {
    const provider = fakeProvider(extraction([line()]));
    const out = await extractExpenses({ kind: "image", image: { data: Buffer.from([1, 2, 3]), mime: "image/jpeg" } }, estimate, provider, NOW);
    const req = provider.extract.mock.calls[0]![0];
    expect(req.image.mime).toBe("image/jpeg");
    expect(req.systemPrompt).toContain("cement01");
    expect(out.sourceText).toBeNull();
    expect(out.extraction.lines[0]!.estimateItemId).toBe("cement01");
    expect(out.extraction.receiptDate?.toISOString()).toBe("2026-12-02T12:00:00.000Z");
  });

  it("audio: transcribes with the domain vocabulary, then extracts from the transcript", async () => {
    const provider = fakeProvider(extraction([line({ quantity: 10, unitPrice: 9, totalAmount: 90 })]));
    const out = await extractExpenses({ kind: "audio", audio: { data: Buffer.from("x"), mime: "audio/wav", ext: "wav" } }, estimate, provider, NOW);
    expect(provider.transcribe.mock.calls[0]![1]).toContain("şpaklyovka");
    expect(provider.extract.mock.calls[0]![0].userText).toContain("on kisə sement doqquz manatdan");
    expect(provider.extract.mock.calls[0]![0].image).toBeUndefined();
    expect(out.sourceText).toBe("on kisə sement doqquz manatdan");
  });

  it("fails clearly on silence, schema violations and empty receipts", async () => {
    const audio = { kind: "audio" as const, audio: { data: Buffer.from("x"), mime: "audio/wav", ext: "wav" } };
    await expect(extractExpenses(audio, estimate, fakeProvider({}, "  "), NOW)).rejects.toThrow(AiProviderError);
    await expect(extractExpenses({ kind: "text", text: "10 kisə sement" }, estimate, fakeProvider({ items: "nope" }), NOW)).rejects.toMatchObject({
      messageAz: expect.stringContaining("oxuya bilmədi"),
    });
    await expect(extractExpenses({ kind: "text", text: "salam" }, estimate, fakeProvider(extraction([])), NOW)).rejects.toMatchObject({
      messageAz: "Göndərilən məlumatda xərc sətri tapılmadı.",
    });
    await expect(extractExpenses({ kind: "text", text: "x" }, estimate, fakeProvider(extraction([line()])), NOW)).rejects.toThrow(AiProviderError);
  });

  it("converts guard rejections into provider errors with the Azerbaijani message", async () => {
    const provider = fakeProvider(extraction([line({ totalAmount: 99_000_000 })]));
    await expect(extractExpenses({ kind: "text", text: "çox pul" }, estimate, provider, NOW)).rejects.toMatchObject({ name: "AiProviderError", messageAz: expect.stringContaining("qeyri-real") });
  });
});

function mockFetch(responses: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return responses.shift() ?? new Response("{}", { status: 500 });
  };
  return { fetchImpl, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("OpenAI adapter", () => {
  it("requests strict structured output with the image as a data URL", async () => {
    const { fetchImpl, calls } = mockFetch([json({ choices: [{ message: { content: JSON.stringify(extraction([line()])) } }] })]);
    const provider = new OpenAiProvider("sk-test", { extract: "gpt-4o", transcribe: "whisper-1" }, fetchImpl);
    const out = await provider.extract({ systemPrompt: "SYS", userText: "USER", image: { data: Buffer.from([0xff, 0xd8]), mime: "image/jpeg" } });
    expect(out).toMatchObject({ vendorName: "Dərnəgül Tikinti Bazarı" });
    expect(calls[0]!.url).toBe("https://api.openai.com/v1/chat/completions");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.model).toBe("gpt-4o");
    expect(body.temperature).toBe(0);
    expect(body.response_format).toMatchObject({ type: "json_schema", json_schema: { strict: true, name: "receipt_extraction" } });
    expect(body.messages[0]).toEqual({ role: "system", content: "SYS" });
    expect(body.messages[1].content[1].image_url.url).toBe("data:image/jpeg;base64,/9g=");
  });

  it("transcribes with Whisper in Azerbaijani with a vocabulary prompt", async () => {
    const { fetchImpl, calls } = mockFetch([json({ text: " on kisə sement " })]);
    const provider = new OpenAiProvider("sk-test", { extract: "gpt-4o", transcribe: "whisper-1" }, fetchImpl);
    expect(await provider.transcribe({ data: Buffer.from("RIFF"), mime: "audio/wav", ext: "wav" }, "VOCAB")).toBe("on kisə sement");
    expect(calls[0]!.url).toBe("https://api.openai.com/v1/audio/transcriptions");
    const form = calls[0]!.init.body as FormData;
    expect(form.get("language")).toBe("az");
    expect(form.get("model")).toBe("whisper-1");
    expect(form.get("prompt")).toBe("VOCAB");
    expect((form.get("file") as File).name).toBe("voice.wav");
  });

  it("maps HTTP failures and refusals to safe Azerbaijani messages", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const req = { systemPrompt: "S", userText: "U" };
    const make = (r: Response) => new OpenAiProvider("sk-secret", { extract: "m", transcribe: "w" }, mockFetch([r]).fetchImpl);
    await expect(make(json({ error: "bad key sk-secret" }, 401)).extract(req)).rejects.toMatchObject({ status: 401, messageAz: expect.stringContaining("açarı yanlışdır") });
    await expect(make(json({}, 429)).extract(req)).rejects.toMatchObject({ status: 429, messageAz: expect.stringContaining("məşğuldur") });
    await expect(make(json({ choices: [{ message: { content: null, refusal: "no" } }] })).extract(req)).rejects.toMatchObject({ messageAz: expect.stringContaining("imtina") });
    await expect(make(json({ choices: [{ message: { content: "not json" } }] })).extract(req)).rejects.toThrow(AiProviderError);
    errSpy.mockRestore();
  });
});

describe("Gemini adapter", () => {
  it("sends inline image data with a response schema and reads the JSON text", async () => {
    const { fetchImpl, calls } = mockFetch([json({ candidates: [{ content: { parts: [{ text: JSON.stringify(extraction([line()])) }] } }] })]);
    const provider = new GeminiProvider("g-key", "gemini-2.5-flash", fetchImpl);
    const out = await provider.extract({ systemPrompt: "SYS", userText: "USER", image: { data: Buffer.from("img"), mime: "image/png" } });
    expect(out).toMatchObject({ rawSummaryAz: "Sement alınıb." });
    expect(calls[0]!.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect((calls[0]!.init.headers as Record<string, string>)["x-goog-api-key"]).toBe("g-key");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.systemInstruction.parts[0].text).toBe("SYS");
    expect(body.contents[0].parts[1].inline_data).toEqual({ mime_type: "image/png", data: Buffer.from("img").toString("base64") });
    expect(body.generationConfig).toMatchObject({ responseMimeType: "application/json", temperature: 0 });
    expect(body.generationConfig.responseSchema.type).toBe("OBJECT");
  });

  it("transcribes audio and surfaces safety blocks", async () => {
    const ok = mockFetch([json({ candidates: [{ content: { parts: [{ text: "on kisə " }, { text: "sement" }] } }] })]);
    expect(await new GeminiProvider("k", "m", ok.fetchImpl).transcribe({ data: Buffer.from("a"), mime: "audio/ogg", ext: "ogg" }, "V")).toBe("on kisə sement");
    expect(JSON.parse(String(ok.calls[0]!.init.body)).contents[0].parts[1].inline_data.mime_type).toBe("audio/ogg");
    const blocked = mockFetch([json({ promptFeedback: { blockReason: "SAFETY" } })]);
    await expect(new GeminiProvider("k", "m", blocked.fetchImpl).extract({ systemPrompt: "S", userText: "U" })).rejects.toMatchObject({ messageAz: expect.stringContaining("imtina") });
  });
});
