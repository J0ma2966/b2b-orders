import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { setCredit } from "@/lib/delivery";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { ownShop, shopView } from "@/lib/api/supplier-office";

const schema = z.object({
  creditAllowed: z.boolean(),
  // Лимит долга; null — без лимита
  creditLimit: z.number().min(0).max(1e12).nullable().default(null),
  // Срок оплаты в днях; null — без срока
  paymentTermDays: z.number().int().min(1).max(365).nullable().default(null),
});

// Разрешить или запретить магазину работу в долг, лимит и срок оплаты. Запрос задаёт итог,
// его можно повторять.
export const PUT = api<RouteContext<"/api/v1/supplier/shops/[id]/credit">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  await ownShop(ctx, id);
  const r = await setCredit(ctx.supplier.id, id, body.creditAllowed, body.creditLimit, body.paymentTermDays);
  await writeAudit({
    entity: "ShopAccount",
    entityId: id,
    action: "credit.update",
    actorRole: ctx.actorRole,
    supplierId: ctx.supplier.id,
    shopId: id,
    changes: [{ field: "creditAllowed", old: r.before.creditAllowed, new: body.creditAllowed }, { field: "creditLimit", old: r.before.creditLimit, new: body.creditLimit }, { field: "paymentTermDays", old: r.before.paymentTermDays, new: body.paymentTermDays }],
  });
  return json({ shop: await shopView(ctx, id, 100, tOf(req)) });
});
