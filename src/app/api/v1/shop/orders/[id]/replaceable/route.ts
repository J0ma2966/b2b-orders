import { shopAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { replaceableView } from "@/lib/api/replacements";

// Какие позиции полученного заказа можно заявить на замену и сколько (для формы заявки)
export const GET = api<RouteContext<"/api/v1/shop/orders/[id]/replaceable">>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  const { id } = await params;
  return json(await replaceableView(ctx, id, tOf(req)));
});
