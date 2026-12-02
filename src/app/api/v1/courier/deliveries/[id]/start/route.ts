import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { startDelivery } from "@/lib/delivery";
import { courierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { deliveryView } from "@/lib/api/courier";

// «Выехал»: заказ переходит в «В пути», магазин получает уведомление.
// Повтор запроса безопасен: если заказ уже в пути, ничего не меняется (already: true).
export const POST = api<RouteContext<"/api/v1/courier/deliveries/[id]/start">>(async (req, { params }) => {
  const ctx = await courierAuth(req);
  const { id } = await params;
  const order = await db.order.findUnique({ where: { id }, select: { courierId: true, supplierId: true, status: true } });
  const already = !!order && order.courierId === ctx.user.id && order.status === "IN_TRANSIT";
  if (!already) {
    await startDelivery(ctx.user.id, id);
    await writeAudit({ entity: "Order", entityId: id, action: "delivery.start", actorRole: ctx.actorRole, supplierId: order?.supplierId ?? null });
  }
  return json({ already, delivery: await deliveryView(ctx, id, tOf(req)) });
});
