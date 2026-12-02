import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { resolveProblem } from "@/lib/delivery";
import { supplierAuth } from "@/lib/api/auth";
import { api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { orderView, ownOrder } from "@/lib/api/supplier";

const schema = z.object({
  // continue — доставщик везёт дальше; back_to_ready — вернуть на склад и назначить заново; cancel — отменить заказ
  resolution: z.enum(["continue", "back_to_ready", "cancel"]),
  comment: z.string().trim().max(1000).optional(),
});

// Решение по проблеме, о которой сообщил доставщик
export const POST = api<RouteContext<"/api/v1/supplier/orders/[id]/problem">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const comment = body.comment || null;
  return idempotent(req, ctx.user.id, async () => {
    await ownOrder(ctx, id);
    await resolveProblem(ctx.supplier.id, id, body.resolution, comment, ctx.actorRole);
    await writeAudit({ entity: "Order", entityId: id, action: `problem.${body.resolution}`, actorRole: ctx.actorRole, supplierId: ctx.supplier.id, comment });
    return { status: 200, body: { order: await orderView(ctx, id, tOf(req)) } };
  });
});
