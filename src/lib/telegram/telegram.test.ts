import { describe, expect, it, vi } from "vitest";
import { openSecret, sealSecret } from "@/lib/secret-box";
import type { IntakeResultDTO } from "@/lib/services/receipt-intake";
import { buildBrandingKey, parseStorageKey } from "@/lib/storage";
import { TelegramApiError, TelegramClient } from "./api";
import {
  approvalKeyboard,
  batchIdFromRejectPrompt,
  decisionNotice,
  decodeCallback,
  encodeCallback,
  esc,
  hesabatPrompt,
  HESABAT_MARKER,
  normalizeLinkCode,
  ownerAlert,
  parseCommand,
  projectKeyboard,
  rejectPrompt,
  submitterSummary,
} from "./format";

const ORG = "cm0000000000000000000000a";
const BATCH = "3f2b8c1e-9d4a-4e2b-8f1a-0c9d8e7f6a5b";

describe("callback data", () => {
  it("round-trips every action and stays within Telegram's 64-byte limit", () => {
    for (const action of [
      { kind: "project", id: "cm1234567890abcdefghijklm" },
      { kind: "approve", batchId: BATCH },
      { kind: "reject", batchId: BATCH },
      { kind: "publish", logId: "cm1234567890abcdefghijklm" },
    ] as const) {
      const data = encodeCallback(action);
      expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
      expect(decodeCallback(data)).toEqual(action);
    }
  });

  it("rejects unknown prefixes and malformed ids", () => {
    expect(decodeCallback(undefined)).toBeNull();
    expect(decodeCallback("xx:abc")).toBeNull();
    expect(decodeCallback("ap:")).toBeNull();
    expect(decodeCallback("ap:abc;drop")).toBeNull();
    expect(decodeCallback(`ap:${"a".repeat(41)}`)).toBeNull();
  });
});

describe("commands", () => {
  it("parses commands with bot suffixes and arguments", () => {
    expect(parseCommand("/start OBY7K2")).toEqual({ name: "start", arg: "OBY7K2" });
    expect(parseCommand("/start")).toEqual({ name: "start", arg: null });
    expect(parseCommand("/obyekt@ObyektBot")).toEqual({ name: "obyekt" });
    expect(parseCommand("/hesabat Elektrik bitdi")).toEqual({ name: "hesabat", arg: "Elektrik bitdi" });
    expect(parseCommand("/HELP")).toEqual({ name: "help" });
    expect(parseCommand("/foo")).toEqual({ name: "unknown" });
  });

  it("treats plain text (including expense text) as no command", () => {
    expect(parseCommand("10 kisə sement 9 manatdan")).toBeNull();
    expect(parseCommand(undefined)).toBeNull();
    expect(parseCommand("")).toBeNull();
  });

  it("normalizes hand-typed link codes", () => {
    expect(normalizeLinkCode(" oby 7k2 ")).toBe("OBY7K2");
  });
});

describe("stateless follow-up markers", () => {
  it("finds the batch id in the reject prompt as Telegram returns it (plain text)", () => {
    const html = rejectPrompt(BATCH, "Sement <10 kisə>");
    const plain = html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    expect(batchIdFromRejectPrompt(plain)).toBe(BATCH);
    expect(batchIdFromRejectPrompt("Qaimə analiz edilir")).toBeNull();
  });

  it("marks the /hesabat prompt", () => {
    expect(hesabatPrompt()).toContain(HESABAT_MARKER);
  });
});

const result: IntakeResultDTO = {
  batchId: BATCH,
  projectId: "p1",
  vendorName: "Bazar <A&B>",
  summary: "Sement",
  sourceText: "10 kisə sement",
  overallConfidence: "0.920",
  total: "160.00",
  lines: [
    {
      id: "e1",
      itemName: "Sement",
      category: "MATERIAL",
      quantity: "10",
      unit: "kisə",
      unitPrice: "11.00",
      totalAmount: "110.00",
      estimateItemName: "Norm Sement 400",
      matchSource: "ai",
      confidence: "0.95",
      mathCorrected: false,
      anomalies: [{ code: "PRICE_SPIKE", severity: "CRITICAL", messageAz: "Qiymət plandan 29% bahadır (Plan: 8.50 ₼)", expectedValue: "8.50", actualValue: "11.00" }],
    },
    {
      id: "e2",
      itemName: "Fəhlə",
      category: "LABOR",
      quantity: "1",
      unit: "gün",
      unitPrice: "50.00",
      totalAmount: "50.00",
      estimateItemName: null,
      matchSource: null,
      confidence: "0.75",
      mathCorrected: true,
      anomalies: [],
    },
  ],
};

describe("texts", () => {
  it("escapes HTML in user-provided values", () => {
    expect(esc("<b>&</b>")).toBe("&lt;b&gt;&amp;&lt;/b&gt;");
    expect(ownerAlert(result, "Mənzil <1>", "Əli")).toContain("Bazar &lt;A&amp;B&gt;");
    expect(ownerAlert(result, "Mənzil <1>", "Əli")).not.toContain("<1>");
  });

  it("owner alert flags anomalies and carries the full breakdown", () => {
    const text = ownerAlert(result, "Mənzil", "Əli");
    expect(text).toContain("ANOMALİYA");
    expect(text).toContain("Plan: 8.50");
    expect(text).toContain("smetadan kənar");
    expect(text).toContain("160");
  });

  it("submitter summary lists every line and the total", () => {
    const text = submitterSummary(result, "Mənzil");
    expect(text).toContain("2 xərc sətri");
    expect(text).toContain("Sement");
    expect(text).toContain("Fəhlə");
    expect(text).toContain("qiymət cəmdən hesablandı");
  });

  it("decision notice includes the reason for rejections", () => {
    expect(decisionNotice("REJECTED", [{ itemName: "Sement", totalAmount: "110.00" }], "Mənzil", "Direktor", "Qiymət baha <!>")).toContain("Qiymət baha &lt;!&gt;");
    expect(decisionNotice("APPROVED", [{ itemName: "Sement", totalAmount: "110.00" }], "Mənzil", "Direktor", null)).not.toContain("Səbəb");
  });

  it("keyboards: URL button only when a panel URL is given; active project ticked", () => {
    expect(approvalKeyboard(BATCH, null).inline_keyboard).toHaveLength(1);
    expect(approvalKeyboard(BATCH, "https://app.obyektos.az/approvals").inline_keyboard[1]![0]).toEqual({ text: "🌐 Paneldə aç", url: "https://app.obyektos.az/approvals" });
    const kb = projectKeyboard(
      [
        { id: "a", name: "Bir", code: "A-1" },
        { id: "b", name: "İki", code: "B-1" },
      ],
      "b",
    );
    expect(kb.inline_keyboard[1]![0]!.text.startsWith("✅")).toBe(true);
    expect(kb.inline_keyboard[0]![0]!.text.startsWith("✅")).toBe(false);
  });
});

describe("secret box", () => {
  const master = "x".repeat(40);
  it("round-trips and binds the purpose and master secret", () => {
    const sealed = sealSecret("123456:ABCDEF", master, "telegram-bot-token");
    expect(sealed).not.toContain("ABCDEF");
    expect(openSecret(sealed, master, "telegram-bot-token")).toBe("123456:ABCDEF");
    expect(openSecret(sealed, master, "other")).toBeNull();
    expect(openSecret(sealed, "y".repeat(40), "telegram-bot-token")).toBeNull();
  });

  it("detects tampering and garbage", () => {
    const sealed = sealSecret("secret", master, "p");
    const parts = sealed.split(".");
    parts[3] = Buffer.from("SECRET").toString("base64url");
    expect(openSecret(parts.join("."), master, "p")).toBeNull();
    expect(openSecret("plain-token", master, "p")).toBeNull();
    expect(sealSecret("secret", master, "p")).not.toBe(sealed); // random IV
  });
});

describe("TelegramClient", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("posts JSON to the method URL with HTML parse mode", async () => {
    const fetchImpl = vi.fn(async () => json({ ok: true, result: { message_id: 5, chat: { id: 1, type: "private" }, date: 0 } }));
    const client = new TelegramClient("123:TOKEN", fetchImpl, "https://tg.test");
    const msg = await client.sendMessage(1, "<b>Salam</b>", { replyTo: 3 });
    expect(msg.message_id).toBe(5);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://tg.test/bot123:TOKEN/sendMessage");
    expect(JSON.parse(init.body as string)).toMatchObject({ chat_id: 1, text: "<b>Salam</b>", parse_mode: "HTML", reply_parameters: { message_id: 3 } });
  });

  it("raises TelegramApiError without leaking the token", async () => {
    const client = new TelegramClient("123:TOKEN", async () => json({ ok: false, description: "Unauthorized" }, 401), "https://tg.test");
    const error = await client.getMe().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TelegramApiError);
    expect((error as TelegramApiError).status).toBe(401);
    expect(String((error as Error).message)).not.toContain("TOKEN");
  });

  it("downloads files and enforces the size limit", async () => {
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const fetchImpl = vi.fn(async (url: string) => (url.includes("/file/bot") ? new Response(bytes) : json({ ok: true, result: { file_path: "photos/a.jpg", file_size: bytes.length } })));
    const client = new TelegramClient("123:TOKEN", fetchImpl, "https://tg.test");
    expect((await client.downloadFile("F1", 100)).equals(bytes)).toBe(true);
    expect(fetchImpl.mock.calls[1]![0]).toBe("https://tg.test/file/bot123:TOKEN/photos/a.jpg");
    await expect(client.downloadFile("F1", 3)).rejects.toMatchObject({ status: 413 });
  });
});

describe("branding storage keys", () => {
  it("builds org-level keys without a project", () => {
    const key = buildBrandingKey(ORG, "png", new Date("2026-03-05T00:00:00Z"));
    expect(key).toMatch(new RegExp(`^org/${ORG}/branding/2026/03/[0-9a-f-]{36}\\.png$`));
    expect(parseStorageKey(key)).toEqual({ organizationId: ORG, projectId: null, folder: "branding" });
    expect(parseStorageKey(`org/${ORG}/branding/2026/03/x.svg`)).toBeNull();
  });
});
