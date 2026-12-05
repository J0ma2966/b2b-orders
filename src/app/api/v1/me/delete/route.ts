import { z } from "zod";
import { verifyPassword } from "@/lib/auth/password";
import { writeAudit } from "@/lib/audit";
import { deleteUserAccount } from "@/lib/account-deletion";
import { apiAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";

const schema = z.object({
  password: z.string().min(1, "Неверный пароль"),
  confirm: z.literal(true, { error: "Подтвердите удаление" }),
});

// Удалить свой аккаунт (как «Удалить аккаунт» на сайте; требование App Store и Google Play).
// Имя, телефон, пароль, сессии и уведомления удаляются сразу; заказы и долги остаются у
// организаций без имени и телефона. Токен после этого не работает.
export const POST = api(async (req) => {
  const auth = await apiAuth(req, { allowTempPassword: true });
  const body = await readBody(req, schema);
  if (auth.user.isSuperAdmin) throw new ApiError(403, "forbidden", "Аккаунт супер-администратора удаляется только через сервер");
  if (!(await verifyPassword(body.password, auth.user.passwordHash))) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { password: ["Неверный пароль"] });
  await writeAudit({ entity: "User", entityId: auth.user.id, action: "account_deleted", actorRole: "USER" });
  await deleteUserAccount(auth.user.id);
  return json({ deleted: true });
});
