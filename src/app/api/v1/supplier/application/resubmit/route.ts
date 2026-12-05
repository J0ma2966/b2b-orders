import { db } from "@/lib/db";
import { resubmitSupplier } from "@/lib/supplier-settings";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, tOf } from "@/lib/api/http";
import { homeView } from "@/lib/api/supplier-home";

// Отправить заявку на проверку повторно (после «Нужны сведения» или отказа), исправив профиль
// через PUT /supplier/profile. Повтор после отправки получит 422.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req, { allowInactive: true });
  if (!(await resubmitSupplier({ role: ctx.membership.role, supplier: ctx.supplier }, ctx.user.id))) {
    throw new ApiError(422, "rejected", "Заявку сейчас отправить нельзя");
  }
  const supplier = await db.supplier.findUniqueOrThrow({ where: { id: ctx.supplier.id } });
  return json(await homeView(ctx, supplier, tOf(req)));
});
