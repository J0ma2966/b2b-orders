import { writeAudit } from "@/lib/audit";
import { sendForcedRequest, withdrawForcedRequest } from "@/lib/orders";
import { supplierAuth } from "@/lib/api/auth";
import { api, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { orderView, ownOrder } from "@/lib/api/supplier";

// Обязательная продажа: отправить магазину добавленные позиции на согласие. Пока магазин не
// ответит, заказ не принимается, не собирается и не уходит доставщику. Отказ магазина отменяет заказ.
export const POST = api<RouteContext<"/api/v1/supplier/orders/[id]/forced-request">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  return idempotent(req, ctx.user.id, async () => {
    await ownOrder(ctx, id);
    await sendForcedRequest(ctx.supplier.id, id, ctx.actorRole);
    await writeAudit({ entity: "Order", entityId: id, action: "forced.request", actorRole: ctx.actorRole, supplierId: ctx.supplier.id });
    return { status: 200, body: { order: await orderView(ctx, id, tOf(req)) } };
  });
});

// Отозвать запрос (магазин ещё не ответил), чтобы изменить позиции
export const DELETE = api<RouteContext<"/api/v1/supplier/orders/[id]/forced-request">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  return idempotent(req, ctx.user.id, async () => {
    await ownOrder(ctx, id);
    await withdrawForcedRequest(ctx.supplier.id, id, ctx.actorRole);
    await writeAudit({ entity: "Order", entityId: id, action: "forced.withdraw", actorRole: ctx.actorRole, supplierId: ctx.supplier.id });
    return { status: 200, body: { order: await orderView(ctx, id, tOf(req)) } };
  });
});
