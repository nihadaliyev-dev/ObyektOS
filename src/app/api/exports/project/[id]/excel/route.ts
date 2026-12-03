import { getProjectWorkbookData } from "@/lib/dal/exports";
import { attachment, exportRoute } from "@/lib/exports/http";
import { exportFileName } from "@/lib/exports/proposal";
import { buildProjectWorkbook } from "@/lib/exports/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/exports/project/:id/excel — internal multi-sheet financial workbook (finance roles only). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return exportRoute(async () => {
    const data = await getProjectWorkbookData(id);
    const buffer = await buildProjectWorkbook(data).xlsx.writeBuffer();
    const ascii = exportFileName("Hesabat", data.project.code, "xlsx");
    return new Response(new Uint8Array(buffer), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": attachment("attachment", ascii, `Hesabat-${data.project.code}.xlsx`),
        "cache-control": "private, no-store",
      },
    });
  });
}
