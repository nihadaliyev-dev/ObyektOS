import "server-only";
import { getAuthContext } from "@/lib/auth";
import { can } from "@/lib/auth/permissions";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/lib/dal/errors";

/**
 * Wraps a file-export route: authenticates (401), requires `finance:view` (403), and maps DAL
 * errors to plain-text HTTP responses. The DAL re-checks the permission and tenant scope itself.
 */
export async function exportRoute(produce: () => Promise<Response>): Promise<Response> {
  const text = (status: number, body: string) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
  try {
    const ctx = await getAuthContext();
    if (!ctx) return text(401, "Daxil olun.");
    if (!can(ctx.role, "finance:view")) return text(403, "Bu sənədi yükləmək üçün icazəniz yoxdur.");
    return await produce();
  } catch (error) {
    if (error instanceof UnauthorizedError) return text(401, "Daxil olun.");
    if (error instanceof ForbiddenError) return text(403, "Bu sənədi yükləmək üçün icazəniz yoxdur.");
    if (error instanceof NotFoundError) return text(404, "Obyekt tapılmadı.");
    throw error;
  }
}

/** Content-Disposition with an ASCII fallback and an RFC 5987 UTF-8 name. */
export function attachment(kind: "inline" | "attachment", asciiName: string, utf8Name: string): string {
  return `${kind}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(utf8Name)}`;
}
