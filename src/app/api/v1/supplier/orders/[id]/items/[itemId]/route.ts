import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { removeForcedItem } from "@/lib/orders";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { orderView, ownOrder } from "@/lib/api/supplier";

// Убрать позицию, добавленную поставщиком. Повтор безопасен: если позиции уже нет, ответ тот же.
export const DELETE = api<RouteContext<"/api/v1/supplier/orders/[id]/items/[itemId]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id, itemId } = await params;
  await ownOrder(ctx, id);
  const item = await db.orderItem.findUnique({ where: { id: itemId }, select: { orderId: true } });
  if (item && item.orderId === id) {
    await removeForcedItem(ctx.supplier.id, itemId, ctx.actorRole);
    await writeAudit({ entity: "Order", entityId: id, action: "item.forced_remove", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: "item", old: itemId, new: null }] });
  }
  return json({ order: await orderView(ctx, id, tOf(req)) });
});
