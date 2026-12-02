import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { assignCourier, makeReady, OrderError, supplierOrderAction } from "@/lib/orders";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody, tOf } from "@/lib/api/http";

const schema = z.object({
  op: z.enum(["accept", "ready", "assign"]),
  ids: z.array(z.string().min(1)).min(1, "Отметьте заказы в списке").max(100),
  courierId: z.string().min(1).optional(),
});

// Одно действие для нескольких заказов: принять, «готов», назначить доставщика.
// Каждый заказ обрабатывается отдельно; что не получилось — в results с причиной.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, schema);
  const t = tOf(req);
  if (body.op === "assign" && !body.courierId) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { courierId: ["Выберите доставщика"] });
  const ids = [...new Set(body.ids)];
  const orders = await db.order.findMany({ where: { id: { in: ids }, supplierId: ctx.supplier.id, status: { not: "DRAFT" } }, select: { id: true, number: true, status: true }, orderBy: { number: "asc" } });
  const results: { id: string; number: number | null; ok: boolean; status: string; error?: string }[] = [];
  for (const o of orders) {
    try {
      // Уже принятый заказ при повторе запроса не считается ошибкой
      if (body.op === "accept" && o.status !== "ACCEPTED") await supplierOrderAction(ctx.supplier.id, o.id, "accept", null, ctx.actorRole);
      if (body.op === "ready") await makeReady(ctx.supplier.id, o.id, ctx.actorRole);
      if (body.op === "assign") await assignCourier(ctx.supplier.id, o.id, body.courierId!, ctx.actorRole);
      await writeAudit({ entity: "Order", entityId: o.id, action: `bulk.${body.op}`, actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: body.op === "assign" ? [{ field: "courierId", old: null, new: body.courierId }] : undefined });
      results.push({ id: o.id, number: o.number, ok: true, status: "" });
    } catch (e) {
      if (!(e instanceof OrderError)) throw e;
      results.push({ id: o.id, number: o.number, ok: false, status: "", error: t(e.message) });
    }
  }
  const now = new Map((await db.order.findMany({ where: { id: { in: orders.map((o) => o.id) } }, select: { id: true, status: true } })).map((o) => [o.id, o.status]));
  for (const r of results) r.status = now.get(r.id) ?? "";
  return json({ done: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results });
});
