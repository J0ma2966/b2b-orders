import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { SUPPLIER_LIST_MAX, supplierReplacementsView } from "@/lib/api/supplier-more";

// Заявки магазинов на замену товара, новые сверху. ?status= — один статус, ?q= — товар или
// магазин, ?since= — изменившиеся с прошлой синхронизации, ?cursor= — следующая страница.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  const q = queryOf(req);
  return json(await supplierReplacementsView(ctx, { status: q.str("status"), q: q.str("q"), since: q.date("since"), cursor: q.str("cursor"), limit: q.int("limit", 50, SUPPLIER_LIST_MAX) }, tOf(req)));
});
