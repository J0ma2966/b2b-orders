import { z } from "zod";
import { db } from "@/lib/db";
import { OrderError, removeCartItems, setCartQtyByUnit } from "@/lib/orders";
import { shopAuth } from "@/lib/api/auth";
import { api, json, queryOf, readBody, tOf } from "@/lib/api/http";
import { cartView, checkoutDefaults } from "@/lib/api/shop";

// Корзины магазина (по одной на поставщика) с текущими ценами и остатками
export const GET = api(async (req) => {
  const ctx = await shopAuth(req);
  return json({ carts: await cartView(ctx, tOf(req)), checkoutDefaults: checkoutDefaults(ctx) });
});

const schema = z.object({
  items: z
    .array(z.object({ supplierId: z.string().min(1), unitId: z.string().min(1), qty: z.number().min(0).max(999_999_999) }))
    .min(1)
    .max(200),
});

// Задать количество товаров в корзине: qty — сколько должно стать (0 — убрать). Запрос можно
// повторять сколько угодно раз — результат тот же, поэтому он подходит для очереди действий,
// накопленных без связи. Больше остатка положить нельзя: количество урезается (clamped),
// меньше минимума поставщика — поднимается (raised). В ответе — корзины целиком.
export const PUT = api(async (req) => {
  const ctx = await shopAuth(req);
  const body = await readBody(req, schema);
  const t = tOf(req);
  const results = [];
  for (const item of body.items) {
    try {
      const r = await setCartQtyByUnit(ctx.shop, item.supplierId, item.unitId, item.qty);
      results.push({ unitId: item.unitId, ok: true, ...r });
    } catch (e) {
      if (!(e instanceof OrderError)) throw e;
      results.push({ unitId: item.unitId, ok: false, error: t(e.message) });
    }
  }
  return json({ results, carts: await cartView(ctx, t) });
});

// Очистить корзину поставщика (?supplierId=) или все корзины
export const DELETE = api(async (req) => {
  const ctx = await shopAuth(req);
  const supplierId = queryOf(req).str("supplierId");
  const items = await db.orderItem.findMany({ where: { order: { shopId: ctx.shop.id, status: "DRAFT", ...(supplierId && { supplierId }) } }, select: { id: true } });
  const removed = items.length > 0 ? await removeCartItems(ctx.shop.id, items.map((i) => i.id)) : 0;
  return json({ removed, carts: await cartView(ctx, tOf(req)) });
});
