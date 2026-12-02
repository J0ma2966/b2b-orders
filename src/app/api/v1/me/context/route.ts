import { z } from "zod";
import { db } from "@/lib/db";
import { apiAuth, memberships } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";
import { buildMe } from "@/lib/api/me";

const schema = z.object({ shopId: z.string().optional(), supplierId: z.string().optional() });

// Выбор магазина или поставщика, если пользователь состоит в нескольких
export const PUT = api(async (req) => {
  const auth = await apiAuth(req);
  const body = await readBody(req, schema);
  const m = await memberships(auth);
  const data: { activeShopId?: string; activeSupplierId?: string } = {};
  if (body.shopId !== undefined) {
    if (!m.shops.some((s) => s.shopId === body.shopId)) throw new ApiError(404, "not_found", "Магазин не найден");
    data.activeShopId = body.shopId;
  }
  if (body.supplierId !== undefined) {
    if (!m.suppliers.some((s) => s.supplierId === body.supplierId)) throw new ApiError(404, "not_found", "Поставщик не найден");
    data.activeSupplierId = body.supplierId;
  }
  const session = await db.session.update({ where: { id: auth.session.id }, data });
  return json(await buildMe({ user: auth.user, session }));
});
