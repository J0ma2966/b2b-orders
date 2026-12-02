import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { assignCourier, makeReady } from "@/lib/orders";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { orderView, ownOrder } from "@/lib/api/supplier";

const schema = z.object({
  // id доставщика из списка couriers; null — снять доставщика (заказ вернётся в «Готов»)
  courierId: z.string().min(1).nullable(),
  // true — сначала довести принятый заказ до «Готов» (кнопка «Готов и назначить»)
  makeReady: z.boolean().default(false),
});

// Назначить, сменить или снять доставщика. Задаётся итог («кто везёт»), поэтому запрос
// можно повторять: повторное назначение того же доставщика ничего не меняет.
export const PUT = api<RouteContext<"/api/v1/supplier/orders/[id]/courier">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const before = await ownOrder(ctx, id);
  if (body.makeReady) await makeReady(ctx.supplier.id, id, ctx.actorRole);
  await assignCourier(ctx.supplier.id, id, body.courierId, ctx.actorRole);
  if (before.courierId !== body.courierId || body.makeReady) {
    await writeAudit({
      entity: "Order",
      entityId: id,
      action: body.makeReady ? "status.ready_assign" : body.courierId ? "courier.assign" : "courier.unassign",
      actorRole: ctx.actorRole,
      supplierId: ctx.supplier.id,
      changes: [{ field: "courierId", old: before.courierId, new: body.courierId }],
    });
  }
  return json({ order: await orderView(ctx, id, tOf(req)) });
});
