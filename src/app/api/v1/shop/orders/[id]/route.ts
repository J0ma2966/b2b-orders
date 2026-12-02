import { shopAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { orderView } from "@/lib/api/shop";

// Заказ целиком: позиции, история, доставщик, QR для получения, итог приёмки
export const GET = api<RouteContext<"/api/v1/shop/orders/[id]">>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  return json({ order: await orderView(ctx, (await params).id, tOf(req)) });
});
