import { xlsxResponse } from "@/lib/exports";
import { siteExportSheets } from "@/lib/site-export";

// П7: выгрузка в Excel. /api/export/{supplier|shop|admin}/{orders|debts|report|catalog}?…
export async function GET(req: Request, { params }: RouteContext<"/api/export/[scope]/[kind]">) {
  const { scope, kind } = await params;
  const sheets = await siteExportSheets(scope, kind, new URL(req.url).searchParams);
  if (!sheets) return new Response("Not found", { status: 404 });
  return xlsxResponse(kind, sheets);
}
