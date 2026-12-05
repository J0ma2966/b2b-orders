import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, queryOf, tOf } from "@/lib/api/http";
import { SHOP_EXPORTS, shopExportSheets, xlsxResponse } from "@/lib/exports";

// Выгрузка в Excel (.xlsx) для магазина: orders — заказы (?status=), debts — долги по поставщикам
// (только владелец, как на сайте)
export const GET = api<RouteContext<"/api/v1/shop/export/[kind]">>(async (req, { params }) => {
  const { kind } = await params;
  if (!(SHOP_EXPORTS as readonly string[]).includes(kind)) throw new ApiError(404, "not_found", "Не найдено");
  const ctx = await shopAuth(req, { owner: kind === "debts" });
  const q = queryOf(req);
  const sheets = await shopExportSheets(ctx.shop.id, kind, { status: q.str("status") }, tOf(req));
  if (!sheets) throw new ApiError(404, "not_found", "Не найдено");
  return xlsxResponse(kind, sheets);
});
