import "server-only";
import { lookup } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import path from "node:path";
import type { PdfLogo } from "@/components/pdf/estimate-pdf";
import { keyFromFileUrl, parseStorageKey, storage } from "@/lib/storage";

/**
 * Loads the organization logo for PDF rendering. `logoUrl` is user-controlled, so fetching it from
 * the server is an SSRF vector: only public HTTPS hosts are fetched (private, loopback and
 * link-local addresses are refused after DNS resolution), with a timeout and a size cap.
 * Logos uploaded in /settings (`/api/files/org/<id>/branding/…`) are read straight from storage,
 * and only if they belong to the requesting organization. Legacy `/uploads/...` paths are read
 * from `public/` without leaving that directory.
 * (A DNS-rebinding window between lookup and fetch remains; redirects are refused.)
 * Any failure returns null — the PDF then shows the company name instead of a logo.
 */
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 4000;

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb");
}

/** PNG / JPEG magic bytes — react-pdf supports only these two formats. */
export function sniffImageFormat(buf: Buffer): PdfLogo["format"] | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  return null;
}

async function readLocalUpload(url: string): Promise<Buffer | null> {
  const publicDir = path.join(process.cwd(), "public");
  const resolved = path.resolve(publicDir, `.${decodeURIComponent(url.split("?")[0] ?? "")}`);
  if (!resolved.startsWith(path.join(publicDir, "uploads") + path.sep)) return null;
  const buf = await readFile(resolved);
  return buf.length <= MAX_BYTES ? buf : null;
}

async function fetchPublicHttps(raw: string): Promise<Buffer | null> {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) return null;

  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok || !res.body) return null;
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

async function readStoredBranding(url: string, organizationId: string): Promise<Buffer | null> {
  const key = keyFromFileUrl(url);
  const parsed = key ? parseStorageKey(key) : null;
  if (!key || !parsed || parsed.folder !== "branding" || parsed.organizationId !== organizationId) return null;
  const object = await storage().get(key);
  return object && object.body.length <= MAX_BYTES ? object.body : null;
}

export async function loadLogo(logoUrl: string | null, organizationId: string): Promise<PdfLogo | null> {
  if (!logoUrl) return null;
  try {
    const buf = logoUrl.startsWith("/api/files/")
      ? await readStoredBranding(logoUrl, organizationId)
      : logoUrl.startsWith("/uploads/")
        ? await readLocalUpload(logoUrl)
        : await fetchPublicHttps(logoUrl);
    if (!buf) return null;
    const format = sniffImageFormat(buf);
    return format ? { data: buf, format } : null;
  } catch {
    return null;
  }
}
