import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { OrderError } from "@/lib/orders";
import { toggleShopStaff } from "@/lib/shop-team";
import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";
import { teamView } from "@/lib/api/shop-profile";

// Включить или отключить сотрудника: { isActive }. Отключённый сразу теряет доступ к магазину.
// Задаётся нужное состояние, а не «переключить», поэтому повтор безопасен.
export const PUT = api<RouteContext<"/api/v1/shop/team/[memberId]">>(async (req, { params }) => {
  const ctx = await shopAuth(req, { owner: true });
  const { memberId } = await params;
  const { isActive } = await readBody(req, z.object({ isActive: z.boolean() }));
  const m = await db.shopMember.findUnique({ where: { id: memberId }, select: { shopId: true, role: true, isActive: true } });
  if (!m || m.shopId !== ctx.shop.id || m.role !== "STAFF") throw new ApiError(404, "not_found", "Сотрудник не найден");
  if (m.isActive !== isActive) {
    try {
      const r = await toggleShopStaff(ctx.shop.id, memberId);
      await writeAudit({ entity: "ShopMember", entityId: r.id, action: r.isActive ? "activate" : "deactivate", actorRole: "SHOP", shopId: ctx.shop.id, changes: [{ field: "isActive", old: !r.isActive, new: r.isActive }] });
    } catch (e) {
      if (e instanceof OrderError) throw new ApiError(404, "not_found", e.message);
      throw e;
    }
  }
  return json(await teamView(ctx.shop.id));
});
