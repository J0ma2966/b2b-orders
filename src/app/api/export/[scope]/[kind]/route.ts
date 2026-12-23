import { xlsxResponse } from "@/lib/exports";
import { siteExportSheets } from "@/lib/site-export";
import { exportFileName } from "@/lib/report-export";
import { getT } from "@/lib/i18n/server";

// П7: выгрузка в Excel. /api/export/{supplier|shop|admin}/{orders|debts|report|catalog|sales|couriers|shops-report|products-report}?…
// Имя файла — понятное: «Продажи_01.12–22.12.2026.xlsx»
export async function GET(req: Request, { params }: RouteContext<"/api/export/[scope]/[kind]">) {
  const { scope, kind } = await params;
  const sp = new URL(req.url).searchParams;
  const sheets = await siteExportSheets(scope, kind, sp);
  if (!sheets) return new Response("Not found", { status: 404 });
  return xlsxResponse(kind, sheets, exportFileName(kind, sp, await getT()));
}
