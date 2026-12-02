import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { correctBalance } from "@/lib/delivery";
import { supplierAuth } from "@/lib/api/auth";
import { api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { ownShop, shopView } from "@/lib/api/supplier-office";

const schema = z.object({
  // Со знаком: +200 увеличивает долг магазина, -500 уменьшает
  amount: z.number().min(-1e12).max(1e12).refine((v) => v !== 0, "Укажите сумму со знаком, например +200 или -500"),
  reason: z.string().trim().min(1, "Укажите основание").max(500),
  // Заказ, к которому относится корректировка (необязательно)
  orderId: z.string().min(1).optional(),
});

// Корректировка долга магазина. Ключ Idempotency-Key обязателен.
export const POST = api<RouteContext<"/api/v1/supplier/shops/[id]/corrections">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      await ownShop(ctx, id);
      await correctBalance(ctx.supplier.id, id, body.amount, body.reason, body.orderId ?? null, ctx.actorRole);
      await writeAudit({ entity: body.orderId ? "Order" : "ShopAccount", entityId: body.orderId ?? id, action: "correction", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, shopId: id, comment: body.reason, changes: [{ field: "amount", old: null, new: body.amount }] });
      return { status: 201, body: { shop: await shopView(ctx, id, 100, tOf(req)) } };
    },
    { required: true },
  );
});
