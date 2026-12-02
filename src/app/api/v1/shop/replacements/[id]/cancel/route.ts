import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { cancelReplacement } from "@/lib/replacements";
import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, json, tOf } from "@/lib/api/http";
import { replacementView } from "@/lib/api/replacements";

// Отмена заявки, пока поставщик её не рассмотрел. Повтор для уже отменённой заявки
// отвечает тем же (подходит для очереди действий без связи).
export const POST = api<RouteContext<"/api/v1/shop/replacements/[id]/cancel">>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  const { id } = await params;
  const r = await db.replacement.findUnique({ where: { id }, select: { shopId: true, status: true } });
  if (!r || r.shopId !== ctx.shop.id) throw new ApiError(404, "not_found", "Заявка не найдена");
  if (r.status !== "CANCELLED") {
    await cancelReplacement(ctx.shop.id, id);
    await writeAudit({ entity: "Replacement", entityId: id, action: "cancel", actorRole: "SHOP", shopId: ctx.shop.id });
  }
  return json({ replacement: await replacementView(ctx, id, tOf(req)) });
});
