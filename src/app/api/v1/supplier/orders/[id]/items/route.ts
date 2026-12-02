import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { addForcedItem } from "@/lib/orders";
import { supplierAuth } from "@/lib/api/auth";
import { api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { orderView, ownOrder } from "@/lib/api/supplier";

const schema = z.object({ unitId: z.string().min(1, "Выберите товар"), qty: z.number().positive("Укажите количество").max(999_999_999) });

// Добавить в заказ позицию от поставщика (принудительная продажа): товар резервируется,
// магазин получает уведомление. Ключ Idempotency-Key обязателен: без него повтор запроса
// добавил бы позицию второй раз.
export const POST = api<RouteContext<"/api/v1/supplier/orders/[id]/items">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      await ownOrder(ctx, id);
      await addForcedItem(ctx.supplier.id, id, body.unitId, body.qty, ctx.actorRole);
      await writeAudit({ entity: "Order", entityId: id, action: "item.forced_add", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: "item", old: null, new: body }] });
      return { status: 201, body: { order: await orderView(ctx, id, tOf(req)) } };
    },
    { required: true },
  );
});
