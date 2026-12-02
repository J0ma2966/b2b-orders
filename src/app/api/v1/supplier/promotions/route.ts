import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { validQty } from "@/lib/order-core";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { promotionsView } from "@/lib/api/supplier-office";

export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json({ promotions: await promotionsView(ctx, tOf(req)) });
});

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Неверная дата");
const schema = z.object({
  name: z.string().trim().min(1, "Введите название акции").max(200),
  triggerUnitId: z.string().min(1, "Выберите основной товар"),
  triggerQty: z.number().positive("Укажите количество"),
  giftUnitId: z.string().min(1, "Выберите подарок"),
  giftQty: z.number().positive("Укажите количество"),
  // true — подарок за каждые triggerQty, false — один раз на заказ
  repeatable: z.boolean().default(true),
  // Дни по Ташкенту: с начала первого до конца последнего
  startsAt: day,
  endsAt: day,
});

// Новая акция «купи N — получи подарок». Ключ Idempotency-Key обязателен.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const d = await readBody(req, schema);
  const units = await db.productUnit.findMany({ where: { id: { in: [d.triggerUnitId, d.giftUnitId] }, product: { supplierId: ctx.supplier.id } } });
  const trigger = units.find((u) => u.id === d.triggerUnitId);
  const gift = units.find((u) => u.id === d.giftUnitId);
  if (!trigger || !gift) throw new ApiError(404, "not_found", "Товар не найден");
  const fields: Record<string, string[]> = {};
  if (!validQty(trigger.kind, d.triggerQty)) fields.triggerQty = ["Неверное количество"];
  if (!validQty(gift.kind, d.giftQty)) fields.giftQty = ["Неверное количество"];
  const startsAt = new Date(`${d.startsAt}T00:00:00+05:00`);
  const endsAt = new Date(`${d.endsAt}T23:59:59.999+05:00`);
  if (Number.isNaN(startsAt.getTime())) fields.startsAt = ["Неверная дата"];
  if (Number.isNaN(endsAt.getTime()) || endsAt < startsAt) fields.endsAt = ["Окончание раньше начала"];
  if (Object.keys(fields).length > 0) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, fields);
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      const promo = await db.bonusPromotion.create({ data: { supplierId: ctx.supplier.id, name: d.name, triggerUnitId: trigger.id, triggerQty: d.triggerQty, giftUnitId: gift.id, giftQty: d.giftQty, repeatable: d.repeatable, startsAt, endsAt } });
      await writeAudit({ entity: "BonusPromotion", entityId: promo.id, action: "create", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: "name", old: null, new: d.name }] });
      return { status: 201, body: { id: promo.id, promotions: await promotionsView(ctx, tOf(req)) } };
    },
    { required: true },
  );
});
