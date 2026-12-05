import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { pickingFilter, shippingView } from "@/lib/api/supplier-home";

// Накладные на отгрузку, по одной на заказ. Те же параметры, что у листа сборки.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json(await shippingView(ctx, pickingFilter(queryOf(req)), tOf(req)));
});
