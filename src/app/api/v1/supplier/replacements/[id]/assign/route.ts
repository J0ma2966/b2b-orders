import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { assignReplacement } from "@/lib/replacements";
import { supplierAuth } from "@/lib/api/auth";
import { api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { supplierReplacementView } from "@/lib/api/supplier-more";

const schema = z
  .object({
    // Отдельное задание доставщику…
    courierId: z.string().min(1).optional(),
    // …или отвезти вместе с незакрытым заказом этого магазина
    orderId: z.string().min(1).optional(),
  })
  .refine((d) => !!d.courierId !== !!d.orderId, { path: ["courierId"], message: "Выберите доставщика или заказ" });

// Кто выполнит согласованную замену. Повтор с тем же выбором ничего не портит.
export const POST = api<RouteContext<"/api/v1/supplier/replacements/[id]/assign">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  return idempotent(req, ctx.user.id, async () => {
    await supplierReplacementView(ctx, id, tOf(req));
    await assignReplacement(ctx.supplier.id, id, body.orderId ? { orderId: body.orderId } : { courierId: body.courierId });
    await writeAudit({ entity: "Replacement", entityId: id, action: "assign", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: body.orderId ? "newOrderId" : "courierId", old: null, new: body.orderId ?? body.courierId }] });
    return { status: 200, body: { replacement: await supplierReplacementView(ctx, id, tOf(req)) } };
  });
});
