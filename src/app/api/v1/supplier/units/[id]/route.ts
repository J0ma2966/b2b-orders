import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { validQty } from "@/lib/order-core";
import { changeUnitPrice } from "@/lib/pricing";
import { isSuspiciousDrop } from "@/lib/stock-core";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody, tOf } from "@/lib/api/http";
import { ownUnit, productView } from "@/lib/api/supplier-catalog";

const schema = z.object({
  // null — убрать цену: в этой единице товар заказать нельзя
  price: z.number().min(0).max(1e12).nullable().optional(),
  isActive: z.boolean().optional(),
  // Меньше этого количества в одном заказе заказать нельзя; 0 — минимума нет
  minOrderQty: z.number().min(0).max(999_999).optional(),
  // Порог «мало на складе»; null — убрать
  lowStockThreshold: z.number().min(0).max(999_999_999).nullable().optional(),
});

// Цена, продажа, минимум в заказе и порог «мало на складе» у единицы товара. Передаются только
// меняемые поля, каждое задаёт итоговое значение — запрос можно повторять.
// Снижение цены на 30% и больше уходит на проверку администратору платформы (priceReview: true).
export const PUT = api<RouteContext<"/api/v1/supplier/units/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const unit = await ownUnit(ctx, id);
  if (body.minOrderQty && !validQty(unit.kind, body.minOrderQty)) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { minOrderQty: ["Минимум в заказе: число, 0 или пусто означает без минимума"] });
  let priceReview = false;
  await db.$transaction(async (tx) => {
    const changes: { field: string; old: unknown; new: unknown }[] = [];
    if (body.price !== undefined) {
      const c = await changeUnitPrice(tx, unit, body.price);
      if (c) {
        changes.push({ field: `price:${unit.kind}${unit.customName ? `:${unit.customName}` : ""}`, old: c.old, new: c.new });
        priceReview = isSuspiciousDrop(c.old, c.new);
      }
    }
    const data: { minOrderQty?: number; isActive?: boolean; lowStockThreshold?: number | null } = {};
    if (body.minOrderQty !== undefined && body.minOrderQty !== Number(unit.minOrderQty)) {
      data.minOrderQty = body.minOrderQty;
      changes.push({ field: `minOrderQty:${unit.kind}`, old: Number(unit.minOrderQty), new: body.minOrderQty });
    }
    if (body.isActive !== undefined && body.isActive !== unit.isActive) {
      data.isActive = body.isActive;
      changes.push({ field: `active:${unit.kind}`, old: unit.isActive, new: body.isActive });
    }
    const oldThreshold = unit.lowStockThreshold === null ? null : Number(unit.lowStockThreshold);
    if (body.lowStockThreshold !== undefined && body.lowStockThreshold !== oldThreshold) {
      data.lowStockThreshold = body.lowStockThreshold;
      changes.push({ field: "lowStockThreshold", old: oldThreshold, new: body.lowStockThreshold });
    }
    if (Object.keys(data).length > 0) await tx.productUnit.update({ where: { id }, data });
    if (changes.length > 0) await writeAudit({ entity: "Product", entityId: unit.productId, action: "units.update", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes }, tx);
  });
  return json({ priceReview, product: await productView(ctx, unit.productId, tOf(req)) });
});
