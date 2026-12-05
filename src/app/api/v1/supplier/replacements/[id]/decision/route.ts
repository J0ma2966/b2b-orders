import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { decideReplacement } from "@/lib/replacements";
import { supplierAuth } from "@/lib/api/auth";
import { api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { supplierReplacementView } from "@/lib/api/supplier-more";

const schema = z
  .object({
    approve: z.boolean({ error: "Выберите решение" }),
    // При отказе причина обязательна
    comment: z.string().trim().max(2000).optional(),
  })
  .refine((d) => d.approve || !!d.comment, { path: ["comment"], message: "Укажите причину отказа" });

// Согласовать (новый товар резервируется на складе) или отклонить заявку на замену.
// Idempotency-Key по желанию: повтор с тем же ключом вернёт первый ответ.
export const POST = api<RouteContext<"/api/v1/supplier/replacements/[id]/decision">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const comment = body.comment || null;
  return idempotent(req, ctx.user.id, async () => {
    await supplierReplacementView(ctx, id, tOf(req));
    await decideReplacement(ctx.supplier.id, id, body.approve, comment);
    await writeAudit({ entity: "Replacement", entityId: id, action: body.approve ? "approve" : "reject", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, comment });
    return { status: 200, body: { replacement: await supplierReplacementView(ctx, id, tOf(req)) } };
  });
});
