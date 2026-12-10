import { z } from "zod";
import { deleteMinOrderLimit, minOrderView, updateMinOrderLimit } from "@/lib/min-order";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { limitFields } from "@/lib/api/min-order";

type Ctx = { params: Promise<{ id: string }> };

// Изменить лимит: любые из { name, amount, territoryIds }. territoryIds — итоговый список районов
// лимита: не названные районы остаются без минимума.
export const PUT = api(async (req, { params }: Ctx) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, z.object(limitFields).partial());
  const changed = await updateMinOrderLimit({ role: ctx.membership.role, supplier: ctx.supplier }, id, body);
  return json({ changed: changed > 0, ...(await minOrderView(ctx.supplier.id, tOf(req))) });
});

// Удалить лимит: его районы остаются без минимума
export const DELETE = api(async (req, { params }: Ctx) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  await deleteMinOrderLimit({ role: ctx.membership.role, supplier: ctx.supplier }, id);
  return json({ ok: true, ...(await minOrderView(ctx.supplier.id, tOf(req))) });
});
