import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requestCancel } from "@/lib/delivery";
import { cancelByShop } from "@/lib/orders";
import { shopCanCancel, shopCanRequestCancel } from "@/lib/order-core";
import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { orderView } from "@/lib/api/shop";

const schema = z.object({ reason: z.string().trim().min(1, "Укажите причину отмены").max(1000) });

// Отмена заказа владельцем магазина. До начала доставки заказ отменяется сразу
// (result: "cancelled"), в пути — поставщику уходит запрос на отмену (result: "requested").
export const POST = api<RouteContext<"/api/v1/shop/orders/[id]/cancel">>(async (req, { params }) => {
  const ctx = await shopAuth(req, { owner: true });
  const { id } = await params;
  const { reason } = await readBody(req, schema);
  return idempotent(req, ctx.user.id, async () => {
    const order = await db.order.findUnique({ where: { id }, select: { shopId: true, status: true } });
    if (!order || order.shopId !== ctx.shop.id || order.status === "DRAFT") throw new ApiError(404, "not_found", "Заказ не найден");
    let result: "cancelled" | "requested";
    if (shopCanCancel(order.status)) {
      await cancelByShop(ctx.shop.id, id, reason);
      result = "cancelled";
    } else if (shopCanRequestCancel(order.status)) {
      await requestCancel(ctx.shop.id, id, reason);
      result = "requested";
    } else {
      throw new ApiError(422, "rejected", "Этот заказ уже нельзя отменить");
    }
    await writeAudit({ entity: "Order", entityId: id, action: result === "cancelled" ? "cancel" : "cancel.request", actorRole: "SHOP", shopId: ctx.shop.id, comment: reason });
    return { status: 200, body: { result, order: await orderView(ctx, id, tOf(req)) } };
  });
});
