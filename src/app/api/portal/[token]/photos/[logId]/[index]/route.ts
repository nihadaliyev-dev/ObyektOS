import { resolvePortalPhoto } from "@/lib/dal/portal";
import { portalFileResponse } from "@/lib/portal-file-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Photo of a published site log, authorized by the portal token (no session). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; logId: string; index: string }> }) {
  const { token, logId, index } = await params;
  return portalFileResponse(/^\d{1,2}$/.test(index) ? await resolvePortalPhoto(token, logId, Number(index)) : null);
}
