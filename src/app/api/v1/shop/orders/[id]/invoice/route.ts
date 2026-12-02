import { shopAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { invoiceView } from "@/lib/api/supplier-office";

// Накладная по полученному заказу: приложение сохраняет её и показывает без связи
export const GET = api<RouteContext<"/api/v1/shop/orders/[id]/invoice">>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  return json({ invoice: await invoiceView((await params).id, { shopId: ctx.shop.id }, tOf(req)) });
});
