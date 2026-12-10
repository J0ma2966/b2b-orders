import { z } from "zod";
import { createMinOrderLimit, minOrderView } from "@/lib/min-order";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { limitFields } from "@/lib/api/min-order";


// Минимальная сумма заказа по районам: лимиты поставщика и его районы (limitId null — без минимума)
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json(await minOrderView(ctx.supplier.id, tOf(req)));
});

// Новый лимит: { name, amount, territoryIds }
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, z.object(limitFields));
  const id = await createMinOrderLimit({ role: ctx.membership.role, supplier: ctx.supplier }, body);
  return json({ id, ...(await minOrderView(ctx.supplier.id, tOf(req))) }, 201);
});
