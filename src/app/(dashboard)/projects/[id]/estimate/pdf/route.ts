import { renderToBuffer } from "@react-pdf/renderer";
import { EstimatePdf } from "@/components/pdf/estimate-pdf";
import { getProposalData } from "@/lib/dal/exports";
import { attachment, exportRoute } from "@/lib/exports/http";
import { loadLogo } from "@/lib/exports/logo";
import { buildProposal, exportFileName } from "@/lib/exports/proposal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /projects/:id/estimate/pdf — client-facing commercial proposal (client prices only). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return exportRoute(async () => {
    const data = await getProposalData(id);
    const logo = await loadLogo(data.organization.logoUrl, data.organizationId);
    // EstimatePdf is a plain (hook-free) component; calling it yields the <Document> element renderToBuffer expects.
    const pdf = await renderToBuffer(EstimatePdf({ model: buildProposal(data), logo }));
    const ascii = exportFileName("Teklif", data.project.code, "pdf");
    return new Response(new Uint8Array(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": attachment("inline", ascii, `Təklif-${data.project.code}.pdf`),
        "cache-control": "private, no-store",
      },
    });
  });
}
