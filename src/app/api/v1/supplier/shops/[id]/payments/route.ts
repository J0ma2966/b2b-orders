import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { registerDebtPayment } from "@/lib/delivery";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { ownShop, shopView } from "@/lib/api/supplier-office";

const schema = z.object({
  amount: z.number().positive("Укажите сумму").max(1e12),
  method: z.enum(["CASH", "CARD", "TRANSFER"]).default("CASH"),
  // День оплаты (по Ташкенту); по умолчанию сегодня
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Неверная дата").optional(),
  comment: z.string().trim().max(500).optional(),
});

// Магазин погасил долг (деньги приняты вне доставки). Ключ Idempotency-Key обязателен:
// без него повтор запроса записал бы оплату второй раз.
export const POST = api<RouteContext<"/api/v1/supplier/shops/[id]/payments">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const occurredAt = body.date ? new Date(`${body.date}T12:00:00+05:00`) : new Date();
  if (Number.isNaN(occurredAt.getTime()) || occurredAt > new Date(Date.now() + 86_400_000)) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { date: ["Неверная дата"] });
  const comment = body.comment || null;
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      await ownShop(ctx, id);
      const entry = await registerDebtPayment(ctx.supplier.id, id, body.amount, body.method, occurredAt, comment);
      await writeAudit({ entity: "DebtEntry", entityId: entry.id, action: "debt.payment", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, shopId: id, comment, changes: [{ field: "amount", old: null, new: body.amount }] });
      return { status: 201, body: { shop: await shopView(ctx, id, 100, tOf(req)) } };
    },
    { required: true },
  );
});
