import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { makeReady, supplierOrderAction } from "@/lib/orders";
import { SUPPLIER_ACTION_NEEDS_REASON, supplierOrderTransition, type SupplierOrderAction } from "@/lib/order-core";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody, tOf } from "@/lib/api/http";
import { orderView, ownOrder } from "@/lib/api/supplier";

const schema = z.object({
  action: z.enum(["accept", "assemble", "ready", "reject", "cancel"]),
  // Причина обязательна для reject и cancel — её увидит магазин
  reason: z.string().trim().max(1000).optional(),
});

// Статус, в который переводит действие: по нему узнаём повтор уже выполненного запроса
const TARGET = { accept: "ACCEPTED", assemble: "ASSEMBLING", ready: "READY", reject: "REJECTED", cancel: "CANCELLED_BY_SUPPLIER" } as const;

// Действие поставщика по заказу: принять, начать сборку, готов, отклонить, отменить.
// Повтор безопасен: если заказ уже в нужном статусе, ничего не меняется (already: true).
// ready из «Принят» проходит сборку тем же шагом.
export const POST = api<RouteContext<"/api/v1/supplier/orders/[id]/status">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const action = body.action as SupplierOrderAction;
  const reason = body.reason || null;
  if (SUPPLIER_ACTION_NEEDS_REASON.includes(action) && !reason) {
    throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { reason: ["Укажите причину — её увидит магазин"] });
  }
  const order = await ownOrder(ctx, id);
  const already = order.status === TARGET[action] && supplierOrderTransition(action, order.status) === null;
  if (!already) {
    if (action === "ready") await makeReady(ctx.supplier.id, id, ctx.actorRole);
    else await supplierOrderAction(ctx.supplier.id, id, action, reason, ctx.actorRole);
    await writeAudit({ entity: "Order", entityId: id, action: `status.${action}`, actorRole: ctx.actorRole, supplierId: ctx.supplier.id, comment: reason, changes: [{ field: "status", old: order.status, new: TARGET[action] }] });
  }
  return json({ already, order: await orderView(ctx, id, tOf(req)) });
});
