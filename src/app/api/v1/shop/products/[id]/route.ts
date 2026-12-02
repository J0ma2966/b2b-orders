import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, json, tOf } from "@/lib/api/http";
import { productView, shopNotBlocked } from "@/lib/api/shop";

// Один товар со свежими ценой и остатком (карточка товара)
export const GET = api<RouteContext<"/api/v1/shop/products/[id]">>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  shopNotBlocked(ctx);
  const product = await productView(ctx, (await params).id, tOf(req));
  if (!product) throw new ApiError(404, "not_found", "Товар не найден");
  return json({ product });
});
