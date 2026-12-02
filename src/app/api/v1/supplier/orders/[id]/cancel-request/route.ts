import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { decideCancelRequest } from "@/lib/delivery";
import { supplierAuth } from "@/lib/api/auth";
import { api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { orderView, ownOrder } from "@/lib/api/supplier";

const schema = z.object({ approve: z.boolean(), comment: z.string().trim().max(1000).optional() });

// Магазин попросил отменить заказ, который уже в пути: согласовать (резерв освобождается)
// или отказать (доставка продолжается).
export const POST = api<RouteContext<"/api/v1/supplier/orders/[id]/cancel-request">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const comment = body.comment || null;
  return idempotent(req, ctx.user.id, async () => {
    await ownOrder(ctx, id);
    await decideCancelRequest(ctx.supplier.id, id, body.approve, comment, ctx.actorRole);
    await writeAudit({ entity: "Order", entityId: id, action: body.approve ? "cancel.approve" : "cancel.decline", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, comment });
    return { status: 200, body: { order: await orderView(ctx, id, tOf(req)) } };
  });
});
