import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { GetObjectCommand, PutObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";
import { afterAll, describe, expect, it } from "vitest";
import { downsample, encodeWav } from "@/components/expenses/wav-recorder";
import type { AnomalyReason } from "@/lib/engines/anomaly-engine";
import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, maxBytesFor, sniffMedia } from "./media";
import { redactAnomalyReasons, toEstimateOption, toExpenseDTO, type ExpenseRow } from "./services/dto";
import { buildStorageKey, contentTypeForKey, fileUrl, keyFromFileUrl, LocalStorage, parseStorageKey, S3Storage, type S3Like } from "./storage";

const ORG = "cmx6k9271000aelkoz8vryd10";
const PROJECT = "cmx6k9271001nelkoz8vryd10";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)).concat(new Array(16).fill(0)));

describe("media sniffing (magic bytes, not names)", () => {
  it.each([
    ["jpeg", bytes([0xff, 0xd8, 0xff, 0xe0]), "image", "jpg"],
    ["png", bytes([0x89], "PNG", [0x0d, 0x0a]), "image", "png"],
    ["webp", bytes("RIFF", [0, 0, 0, 0], "WEBP"), "image", "webp"],
    ["ogg", bytes("OggS"), "audio", "ogg"],
    ["webm", bytes([0x1a, 0x45, 0xdf, 0xa3]), "audio", "webm"],
    ["wav", bytes("RIFF", [0, 0, 0, 0], "WAVE"), "audio", "wav"],
    ["mp3/id3", bytes("ID3"), "audio", "mp3"],
    ["m4a", bytes([0, 0, 0, 0x20], "ftypM4A "), "audio", "m4a"],
  ])("%s", (_name, buf, kind, ext) => {
    expect(sniffMedia(buf)).toMatchObject({ kind, ext });
  });

  it("rejects everything else, including HTML/SVG disguised as images", () => {
    expect(sniffMedia(bytes("<svg xmlns="))).toBeNull();
    expect(sniffMedia(bytes("<!DOCTYPE html>"))).toBeNull();
    expect(sniffMedia(bytes("%PDF-1.7"))).toBeNull();
    expect(sniffMedia(new Uint8Array([0xff, 0xd8]))).toBeNull(); // too short
  });

  it("has per-kind size caps", () => {
    expect(maxBytesFor("image")).toBe(MAX_IMAGE_BYTES);
    expect(maxBytesFor("audio")).toBe(MAX_AUDIO_BYTES);
  });
});

describe("storage keys", () => {
  it("builds tenant/project-scoped keys that round-trip through the file URL", () => {
    const key = buildStorageKey(ORG, PROJECT, "receipts", "jpg", new Date("2026-12-03T00:00:00Z"));
    expect(key).toMatch(new RegExp(`^org/${ORG}/projects/${PROJECT}/receipts/2026/12/[0-9a-f-]{36}\\.jpg$`));
    expect(parseStorageKey(key)).toEqual({ organizationId: ORG, projectId: PROJECT, folder: "receipts" });
    expect(keyFromFileUrl(fileUrl(key))).toBe(key);
    expect(contentTypeForKey(key)).toBe("image/jpeg");
  });

  it("rejects traversal, foreign shapes and external URLs", () => {
    expect(parseStorageKey(`org/${ORG}/projects/${PROJECT}/receipts/2026/12/../../../../etc/passwd`)).toBeNull();
    expect(parseStorageKey(`org/${ORG}/projects/${PROJECT}/other/2026/12/00000000-0000-0000-0000-000000000000.jpg`)).toBeNull();
    expect(parseStorageKey(`org/${ORG}/projects/${PROJECT}/receipts/2026/12/00000000-0000-0000-0000-000000000000.html`)).toBeNull();
    expect(keyFromFileUrl("https://example.com/a.jpg")).toBeNull();
    expect(keyFromFileUrl("/api/files/../secret")).toBeNull();
    expect(() => buildStorageKey("../x", PROJECT, "receipts", "jpg")).toThrow();
  });
});

describe("LocalStorage", () => {
  let root: string;
  afterAll(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it("writes, reads and deletes files under its root only", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "obyektos-storage-"));
    const store = new LocalStorage(root);
    const key = buildStorageKey(ORG, PROJECT, "site-logs", "png");
    await store.put(key, Buffer.from("png-bytes"), "image/png");
    expect(await store.get(key)).toEqual({ body: Buffer.from("png-bytes"), contentType: "image/png" });
    // keys are immutable: a second write to the same key fails instead of overwriting
    await expect(store.put(key, Buffer.from("other"), "image/png")).rejects.toThrow();
    await store.delete(key);
    expect(await store.get(key)).toBeNull();
    await expect(store.get("../../etc/passwd")).rejects.toThrow("Invalid storage key");
    expect(await readdir(root)).toEqual(["org"]);
  });
});

describe("S3Storage", () => {
  it("puts with content type and maps NoSuchKey to null", async () => {
    const sent: unknown[] = [];
    const client: S3Like = {
      send: (async (command: unknown) => {
        sent.push(command);
        if (command instanceof GetObjectCommand) {
          throw new S3ServiceException({ name: "NoSuchKey", $fault: "client", $metadata: { httpStatusCode: 404 }, message: "missing" });
        }
        return {};
      }) as S3Like["send"],
    };
    const store = new S3Storage(client, "bucket");
    const key = buildStorageKey(ORG, PROJECT, "receipts", "webp");
    await store.put(key, Buffer.from("x"), "image/webp");
    expect(sent[0]).toBeInstanceOf(PutObjectCommand);
    expect((sent[0] as PutObjectCommand).input).toMatchObject({ Bucket: "bucket", Key: key, ContentType: "image/webp" });
    expect(await store.get(key)).toBeNull();
    await expect(store.put("bad/key", Buffer.from("x"), "image/png")).rejects.toThrow("Invalid storage key");
  });
});

describe("WAV recorder encoding", () => {
  it("writes a valid 16 kHz mono PCM header and clamps samples", () => {
    const wav = new DataView(encodeWav(new Float32Array([0, 1, -1, 2])));
    const ascii = (o: number) => String.fromCharCode(wav.getUint8(o), wav.getUint8(o + 1), wav.getUint8(o + 2), wav.getUint8(o + 3));
    expect([ascii(0), ascii(8), ascii(12), ascii(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(wav.getUint32(24, true)).toBe(16000);
    expect(wav.getUint16(22, true)).toBe(1);
    expect(wav.getUint32(40, true)).toBe(8);
    expect([wav.getInt16(44, true), wav.getInt16(46, true), wav.getInt16(48, true), wav.getInt16(50, true)]).toEqual([0, 32767, -32768, 32767]);
    expect(sniffMedia(new Uint8Array(encodeWav(new Float32Array(16))))).toMatchObject({ kind: "audio", ext: "wav" });
  });

  it("downsamples 48 kHz to 16 kHz", () => {
    const input = Float32Array.from({ length: 48 }, (_, i) => i);
    const out = downsample(input, 48000);
    expect(out.length).toBe(16);
    expect(out[1]).toBe(3);
    expect(downsample(input, 16000)).toBe(input);
  });
});

describe("DTO budget redaction for non-finance users", () => {
  const reasons: AnomalyReason[] = [
    { code: "PRICE_SPIKE", severity: "CRITICAL", messageAz: "Vahid qiymət smetadan 30% bahadır (Plan: 8.50 ₼, Fakt: 11.05 ₼).", expectedValue: "8.50", actualValue: "11.05" },
    { code: "DUPLICATE_RECEIPT", severity: "CRITICAL", messageAz: "Təkrar qaimə riski.", expectedValue: null, actualValue: null },
  ];
  const row: ExpenseRow = {
    id: "e1",
    projectId: PROJECT,
    batchId: null,
    status: "PENDING_APPROVAL",
    source: "WEB",
    category: "MATERIAL",
    itemName: "Sement",
    quantity: "10",
    unit: "kisə",
    unitPrice: "11.05",
    totalAmount: "110.50",
    vendorName: null,
    receiptImageUrl: null,
    rawTranscript: null,
    aiConfidence: null,
    isAnomaly: true,
    anomalySeverity: "CRITICAL",
    anomalyReasons: reasons,
    rejectionReason: null,
    expenseDate: new Date("2026-12-01T10:00:00Z"),
    approvedAt: null,
    project: { name: "Test", code: "T-1" },
    submittedBy: { id: "u1", fullName: "Prorab" },
    approvedBy: null,
    estimateItem: { id: "i1", name: "Norm Sement", unit: "kisə", unitCostPrice: "8.50", plannedQty: "35" },
  };

  it("finance users see the plan; foremen get no budget figures anywhere in the DTO", () => {
    const finance = toExpenseDTO(row, { finance: true });
    expect(finance.estimateItem).toMatchObject({ unitCostPrice: "8.50", plannedQty: "35" });
    expect(finance.anomalyReasons[0]!.messageAz).toContain("8.50");

    const foreman = toExpenseDTO(row, { finance: false });
    expect(foreman.estimateItem).toEqual({ id: "i1", name: "Norm Sement", unit: "kisə", unitCostPrice: null, plannedQty: null });
    expect(JSON.stringify(foreman)).not.toContain("8.50");
    expect(foreman.anomalyReasons.map((r) => r.code)).toEqual(["PRICE_SPIKE", "DUPLICATE_RECEIPT"]);
    expect(redactAnomalyReasons(reasons)[1]).toEqual(reasons[1]);
  });

  it("estimate options drop the planned unit cost for foremen", () => {
    const item = { id: "i1", name: "Norm Sement", unit: "kisə", category: "MATERIAL" as const, unitCostPrice: "8.50", stage: { name: "Hörgü" } };
    expect(toEstimateOption(item, { finance: true }).unitCostPrice).toBe("8.50");
    expect(toEstimateOption(item, { finance: false }).unitCostPrice).toBeNull();
  });
});
