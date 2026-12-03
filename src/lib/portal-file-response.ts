import "server-only";
import { contentTypeForKey, storage } from "@/lib/storage";

const notFound = () => new Response("Fayl tapılmadı.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Streams an already-authorized stored file to the public client portal (or 404). */
export async function portalFileResponse(key: string | null): Promise<Response> {
  if (!key) return notFound();
  const file = await storage().get(key);
  if (!file) return notFound();
  return new Response(new Uint8Array(file.body), {
    headers: {
      "content-type": file.contentType || contentTypeForKey(key),
      "content-length": String(file.body.length),
      "content-disposition": "inline",
      // Short private cache: disabling the portal or unpublishing a log must take effect quickly.
      "cache-control": "private, max-age=600",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex, nofollow",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    },
  });
}
