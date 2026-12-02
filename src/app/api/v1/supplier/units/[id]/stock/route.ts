import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { applyStock } from "@/lib/stock";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { ownUnit, productView } from "@/lib/api/supplier-catalog";

const schema = z.object({
  // INCOME — приход, WRITE_OFF — списание, ADJUSTMENT — корректировка (qty со знаком)
  type: z.enum(["INCOME", "WRITE_OFF", "ADJUSTMENT"]),
  qty: z.number().min(-999_999_999).max(999_999_999),
  reason: z.string().trim().max(500).optional(),
});

// Складская операция. Это «прибавить/убавить», а не «сколько должно быть», поэтому ключ
// Idempotency-Key обязателен: без него повтор запроса провёл бы операцию второй раз.
export const POST = api<RouteContext<"/api/v1/supplier/units/[id]/stock">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const reason = body.reason || null;
  const fields: Record<string, string[]> = {};
  if (body.qty === 0 || (body.type !== "ADJUSTMENT" && body.qty < 0)) fields.qty = [body.type === "ADJUSTMENT" ? "Число со знаком, например -3 или 5" : "Число больше нуля"];
  if (body.type !== "INCOME" && !reason) fields.reason = ["Укажите основание"];
  if (Object.keys(fields).length > 0) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, fields);
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      const unit = await ownUnit(ctx, id);
      await db.$transaction(async (tx) => {
        const after = await applyStock(tx, { unitId: id, type: body.type, qty: body.qty, reason });
        await writeAudit(
          {
            entity: "ProductUnit",
            entityId: id,
            action: `stock.${body.type.toLowerCase()}`,
            actorRole: ctx.actorRole,
            supplierId: ctx.supplier.id,
            comment: reason,
            changes: [{ field: unit.baseUnitId ? "physicalQty:base" : "physicalQty", old: unit.baseUnitId ? null : Number(unit.physicalQty), new: after.physical }],
          },
          tx,
        );
      });
      return { status: 200, body: { product: await productView(ctx, unit.productId, tOf(req)) } };
    },
    { required: true },
  );
});
