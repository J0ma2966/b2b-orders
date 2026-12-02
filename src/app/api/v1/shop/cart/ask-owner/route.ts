import { z } from "zod";
import { askOwnerToCheckout } from "@/lib/shop-team";
import { shopAuth } from "@/lib/api/auth";
import { api, json, readBody } from "@/lib/api/http";

// Сотрудник собрал корзину и просит владельца оформить заказ: владельцу приходит уведомление.
// Не чаще раза в 10 минут на корзину — повтор раньше отвечает sent: false.
export const POST = api(async (req) => {
  const ctx = await shopAuth(req);
  const { supplierId } = await readBody(req, z.object({ supplierId: z.string().min(1) }));
  const r = await askOwnerToCheckout(ctx.shop.id, supplierId, ctx.user.fullName);
  return json(r);
});
