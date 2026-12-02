import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { confirmDelivery } from "@/lib/delivery";
import { courierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { deliveryView } from "@/lib/api/courier";

const qty = z.number().min(0).max(999_999_999);
const schema = z.object({
  // По каждой позиции заказа: сколько привезли и сколько магазин принял
  items: z.array(z.object({ id: z.string().min(1), delivered: qty, accepted: qty })).min(1).max(1000),
  // Сколько денег получено от магазина и как
  received: z.number().min(0).max(1e12),
  method: z.enum(["CASH", "CARD", "TRANSFER"]).default("CASH"),
  // Содержимое QR магазина (B2B-ORDER:…) или код под ним
  qr: z.string().trim().min(1, "Отсканируйте QR магазина или введите код под ним"),
});

// Приёмка: фактические количества, полученные деньги и QR магазина. QR одноразовый, поэтому
// запрос можно сохранять без связи и повторять: повтор той же приёмки ничего не проводит
// второй раз (already: true).
export const POST = api<RouteContext<"/api/v1/courier/deliveries/[id]/confirm">>(async (req, { params }) => {
  const ctx = await courierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const r = await confirmDelivery(ctx.user.id, id, body);
  if (!r.already) {
    const supplierId = (await db.order.findUnique({ where: { id }, select: { supplierId: true } }))?.supplierId ?? null;
    await writeAudit({
      entity: "Order",
      entityId: id,
      action: "delivery.confirm",
      actorRole: ctx.actorRole,
      supplierId,
      changes: [{ field: "status", old: "IN_TRANSIT", new: r.status }, { field: "receivedAmount", old: null, new: body.received }],
    });
  }
  return json({ already: r.already, status: r.status, total: r.total, orderDebt: r.orderDebt, delivery: await deliveryView(ctx, id, tOf(req)) });
});
