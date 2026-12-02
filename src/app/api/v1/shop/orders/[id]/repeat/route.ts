import { repeatOrder } from "@/lib/orders";
import { shopAuth } from "@/lib/api/auth";
import { api, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { cartView } from "@/lib/api/shop";

// «Повторить заказ»: те же товары кладутся в корзину по текущим ценам.
// notes — что добавить не получилось (нет в наличии, снято с продажи).
export const POST = api<RouteContext<"/api/v1/shop/orders/[id]/repeat">>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  const { id } = await params;
  const t = tOf(req);
  return idempotent(req, ctx.user.id, async () => {
    const r = await repeatOrder(ctx.shop, id);
    return { status: 200, body: { supplierId: r.supplierId, added: r.added, notes: r.notes.map((n) => t(n)), carts: await cartView(ctx, t, r.supplierId) } };
  });
});
