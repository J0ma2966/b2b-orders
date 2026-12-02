import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { ORDERS_PAGE_MAX, ordersView } from "@/lib/api/supplier";

// Заказы поставщика. ?filter=active|closed|all|СТАТУС, ?q= номер или магазин,
// ?since= только изменившиеся с прошлой сверки.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  const q = queryOf(req);
  return json(await ordersView(ctx, { filter: q.str("filter") ?? "active", q: q.str("q"), since: q.date("since"), cursor: q.str("cursor"), limit: q.int("limit", 30, ORDERS_PAGE_MAX) }, tOf(req)));
});
