import { z } from "zod";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { verifyPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { finishLoginAttempt, reserveLoginAttempt } from "@/lib/auth/login-attempts";
import { ApiError, api, json, readBody, requestMetaOf } from "@/lib/api/http";
import { tokenResponse } from "@/lib/api/me";
import { saveLocale } from "@/lib/api/locale";

const schema = z.object({
  phone: z.string().trim().min(1, "Введите телефон"),
  password: z.string().min(1, "Введите пароль"),
  locale: z.enum(["ru", "uz"]).optional(),
});

// Вход по телефону и паролю → токен. Те же лимиты неудачных попыток, что у сайта.
export const POST = api(async (req) => {
  const body = await readBody(req, schema);
  const phone = normalizePhone(body.phone);
  if (!phone) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { phone: ["Телефон в формате +998 90 123-45-67"] });

  const meta = requestMetaOf(req);
  const attemptId = await reserveLoginAttempt(phone, meta.ip);
  if (!attemptId) throw new ApiError(429, "too_many_attempts", "Слишком много неудачных попыток. Попробуйте через 15 минут.");

  const user = await db.user.findUnique({ where: { phone } });
  const ok = user ? await verifyPassword(body.password, user.passwordHash) : false;
  await finishLoginAttempt(attemptId, ok && user?.status === "ACTIVE");
  if (!user || !ok) throw new ApiError(401, "invalid_credentials", "Неверный телефон или пароль");
  if (user.status !== "ACTIVE") throw new ApiError(403, "account_blocked", "Учётная запись заблокирована. Обратитесь к администратору.");

  const issued = await issueSession(user.id, {}, meta);
  return json(await tokenResponse(issued, await saveLocale(user, body.locale)));
});
