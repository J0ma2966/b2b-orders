import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "@/lib/auth/password";
import { canResetWithoutCurrent } from "@/lib/auth/session";
import { apiAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";

const schema = z.object({
  current: z.string().optional(),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Минимум ${MIN_PASSWORD_LENGTH} символов`),
});

// Смена пароля. Текущий пароль не нужен 15 минут после входа по коду. Остальные сессии
// (другие телефоны и браузеры) закрываются, этот токен продолжает работать.
export const POST = api(async (req) => {
  const auth = await apiAuth(req, { allowTempPassword: true });
  const body = await readBody(req, schema);
  if (!canResetWithoutCurrent(auth.session)) {
    if (!body.current) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { current: ["Введите текущий пароль"] });
    if (!(await verifyPassword(body.current, auth.user.passwordHash))) {
      throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { current: ["Неверный текущий пароль"] });
    }
  }
  await db.$transaction([
    db.user.update({ where: { id: auth.user.id }, data: { passwordHash: await hashPassword(body.password), mustChangePassword: false } }),
    db.session.update({ where: { id: auth.session.id }, data: { passwordResetUntil: null } }),
    db.session.deleteMany({ where: { userId: auth.user.id, NOT: { id: auth.session.id } } }),
  ]);
  return json({ ok: true });
});
