import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { shopView } from "@/lib/api/supplier-office";

// Карточка магазина: счёт, операции по долгу, последние заказы
export const GET = api<RouteContext<"/api/v1/supplier/shops/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  return json({ shop: await shopView(ctx, (await params).id, queryOf(req).int("entries", 100, 500), tOf(req)) });
});
