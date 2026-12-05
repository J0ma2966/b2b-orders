import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { returnedView, SUPPLIER_LIST_MAX } from "@/lib/api/supplier-more";

// Товар, забранный у магазинов при замене. В остаток он возвращается только отдельным
// решением (PUT /supplier/returned/{id} со статусом BACK_TO_STOCK).
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  const q = queryOf(req);
  return json(await returnedView(ctx, { status: q.str("status"), since: q.date("since"), cursor: q.str("cursor"), limit: q.int("limit", 50, SUPPLIER_LIST_MAX) }, tOf(req)));
});
