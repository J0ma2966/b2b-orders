import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody, tOf } from "@/lib/api/http";
import { promotionsView } from "@/lib/api/supplier-office";

// Включить или остановить акцию. Запрос задаёт итог, его можно повторять.
export const PUT = api<RouteContext<"/api/v1/supplier/promotions/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const { isActive } = await readBody(req, z.object({ isActive: z.boolean() }));
  const promo = await db.bonusPromotion.findUnique({ where: { id } });
  if (!promo || promo.supplierId !== ctx.supplier.id) throw new ApiError(404, "not_found", "Акция не найдена");
  if (promo.isActive !== isActive) {
    await db.bonusPromotion.update({ where: { id }, data: { isActive } });
    await writeAudit({ entity: "BonusPromotion", entityId: id, action: isActive ? "activate" : "deactivate", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: "isActive", old: promo.isActive, new: isActive }] });
  }
  return json({ promotions: await promotionsView(ctx, tOf(req)) });
});
