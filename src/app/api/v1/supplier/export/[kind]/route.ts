import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, queryOf, tOf } from "@/lib/api/http";
import { supplierExportSheets, xlsxResponse } from "@/lib/exports";
import { periodRange, parsePeriod } from "@/lib/report-core";

// Выгрузка в Excel (.xlsx) для кабинета поставщика, как кнопка «Excel» на сайте:
// orders — заказы (?status=), debts — магазины и долги, report — отчёт (?period=, ?from=, ?to=),
// catalog — каталог с ценами и остатком (он же шаблон для загрузки).
export const GET = api<RouteContext<"/api/v1/supplier/export/[kind]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { kind } = await params;
  const q = queryOf(req);
  const query = { status: q.str("status"), period: q.str("period"), from: q.str("from"), to: q.str("to") };
  if (kind === "report") {
    const range = periodRange(parsePeriod(query.period), new Date(), { from: query.from, to: query.to });
    if (range.to.getTime() - range.from.getTime() > 400 * 86_400_000) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { from: ["Неверная дата"] });
  }
  const sheets = await supplierExportSheets(ctx.supplier.id, kind, query, tOf(req));
  if (!sheets) throw new ApiError(404, "not_found", "Не найдено");
  return xlsxResponse(kind, sheets);
});
