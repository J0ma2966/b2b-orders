import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { creditReplacement } from "@/lib/replacements";
import { supplierAuth } from "@/lib/api/auth";
import { api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { supplierReplacementView } from "@/lib/api/supplier-more";

const schema = z.object({ comment: z.string().trim().max(2000).optional() });

// Вместо замены зачесть стоимость товара в баланс магазина (долг уменьшается).
// Ключ Idempotency-Key обязателен: действие меняет деньги.
export const POST = api<RouteContext<"/api/v1/supplier/replacements/[id]/credit">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const comment = body.comment || null;
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      await supplierReplacementView(ctx, id, tOf(req));
      const r = await creditReplacement(ctx.supplier.id, id, comment, ctx.actorRole);
      await writeAudit({ entity: "Replacement", entityId: id, action: "credit", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, comment, changes: [{ field: "creditedAmount", old: null, new: r.amount }] });
      return { status: 200, body: { creditedAmount: r.amount, replacement: await supplierReplacementView(ctx, id, tOf(req)) } };
    },
    { required: true },
  );
});
