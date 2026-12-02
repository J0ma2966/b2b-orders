import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { resetShopStaffPassword } from "@/lib/shop-team";
import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, json } from "@/lib/api/http";

// Новый временный пароль сотруднику (если он забыл свой). Его сессии закрываются.
// Не для тех, кто работает и в других организациях: такие меняют пароль сами (422).
// Пароль не сохраняется для повтора: если ответ потерялся, просто запросите новый.
export const POST = api<RouteContext<"/api/v1/shop/team/[memberId]/reset-password">>(async (req, { params }) => {
  const ctx = await shopAuth(req, { owner: true });
  const { memberId } = await params;
  const m = await db.shopMember.findUnique({ where: { id: memberId }, select: { shopId: true, role: true } });
  if (!m || m.shopId !== ctx.shop.id || m.role !== "STAFF") throw new ApiError(404, "not_found", "Сотрудник не найден");
  const r = await resetShopStaffPassword(ctx.shop.id, memberId);
  await writeAudit({ entity: "User", entityId: r.member.userId, action: "password.reset", actorRole: "SHOP", shopId: ctx.shop.id });
  return json({ memberId, fullName: r.member.user.fullName, tempPassword: r.tempPassword });
});
