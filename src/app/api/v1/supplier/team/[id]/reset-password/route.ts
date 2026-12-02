import { resetSupplierMemberPassword } from "@/lib/supplier-team";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json } from "@/lib/api/http";

// Новый временный пароль сотруднику: приходит в ответе один раз. Все его входы закрываются.
// Пароль нигде не сохраняется: если ответ потерялся, запрос повторяют и получают новый.
export const POST = api<RouteContext<"/api/v1/supplier/team/[id]/reset-password">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const r = await resetSupplierMemberPassword({ userId: ctx.user.id, role: ctx.membership.role, supplier: ctx.supplier }, id);
  if (!r) throw new ApiError(404, "not_found", "Сотрудник не найден");
  return json(r);
});
