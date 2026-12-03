import { getAuthContext } from "@/lib/auth";
import { readProjectFile } from "@/lib/dal/files";
import { NotFoundError, UnauthorizedError } from "@/lib/dal/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const text = (status: number, body: string) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Serves a private receipt / site photo after re-checking session, organization and project access. */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  try {
    if (!(await getAuthContext())) return text(401, "Daxil olun.");
    const file = await readProjectFile(key.join("/"));
    return new Response(new Uint8Array(file.body), {
      headers: {
        "content-type": file.contentType,
        "content-length": String(file.body.length),
        "content-disposition": "inline",
        // Per-user content: browsers may cache, shared caches must not. Keys are immutable (random UUIDs).
        "cache-control": "private, max-age=86400, immutable",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
      },
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) return text(401, "Daxil olun.");
    if (error instanceof NotFoundError) return text(404, "Fayl tapılmadı.");
    throw error;
  }
}
