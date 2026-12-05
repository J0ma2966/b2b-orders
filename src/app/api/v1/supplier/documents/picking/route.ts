import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { pickingFilter, pickingView } from "@/lib/api/supplier-home";

// Лист сборки: товар → сколько всего → по каким магазинам. ?ids=a,b — отмеченные заказы,
// иначе все к сборке, ?date=ГГГГ-ММ-ДД (день доставки), ?courier= (доставщик)
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json(await pickingView(ctx, pickingFilter(queryOf(req)), tOf(req)));
});
