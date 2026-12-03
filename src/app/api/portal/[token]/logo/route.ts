import { resolvePortalLogo } from "@/lib/dal/portal";
import { portalFileResponse } from "@/lib/portal-file-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The organization's current logo for the client portal header (no session). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  return portalFileResponse(await resolvePortalLogo((await params).token));
}
