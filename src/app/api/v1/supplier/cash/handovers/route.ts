import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { acceptHandover, CashError } from "@/lib/cash";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, readBody } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { cashOfficeView } from "@/lib/api/supplier-office";

const schema = z.object({ courierId: z.string().min(1), amount: z.number().positive("Укажите принятую сумму").max(1e12), comment: z.string().trim().max(500).optional() });

// Поставщик принял наличные у доставщика. Расхождение с суммой на руках сохраняется (diff).
// Ключ Idempotency-Key обязателен: без него повтор записал бы сдачу второй раз.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, schema);
  const comment = body.comment || null;
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      let r;
      try {
        r = await acceptHandover(ctx.supplier.id, body.courierId, body.amount, comment);
      } catch (e) {
        if (e instanceof CashError) throw new ApiError(422, "rejected", e.message);
        throw e;
      }
      await writeAudit({ entity: "CashHandover", entityId: r.handover.id, action: "cash.accept", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, comment, changes: [{ field: "amount", old: r.onHand, new: body.amount }] });
      return { status: 201, body: { handoverId: r.handover.id, onHandBefore: r.onHand, diff: r.diff, ...(await cashOfficeView(ctx)) } };
    },
    { required: true },
  );
});
