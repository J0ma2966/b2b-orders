import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
import { issueSession } from "@/lib/auth/session";
import { finishLoginAttempt, reserveLoginAttempt } from "@/lib/auth/login-attempts";
import { verifyLoginCode } from "@/lib/login-code";
import { cleanCode, PASSWORD_RESET_WINDOW_MS } from "@/lib/login-code-core";
import { ApiError, api, json, readBody, requestMetaOf } from "@/lib/api/http";
import { tokenResponse } from "@/lib/api/me";
import { saveLocale } from "@/lib/api/locale";

const schema = z.object({
  phone: z.string().trim().min(1, "Введите телефон"),
  code: z.string().trim().min(1, "Введите 6 цифр кода"),
  locale: z.enum(["ru", "uz"]).optional(),
});

// Проверка кода → токен. 15 минут после входа по коду новый пароль задаётся без старого
// («Забыли пароль?»): passwordResetUntil в ответе.
export const POST = api(async (req) => {
  const body = await readBody(req, schema);
  const phone = normalizePhone(body.phone);
  if (!phone) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { phone: ["Телефон в формате +998 90 123-45-67"] });
  const code = cleanCode(body.code);
  if (!code) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { code: ["Введите 6 цифр кода"] });

  // Общий с паролем счётчик неудач: код нельзя подбирать, чередуя с паролем
  const meta = requestMetaOf(req);
  const attemptId = await reserveLoginAttempt(phone, meta.ip);
  if (!attemptId) throw new ApiError(429, "too_many_attempts", "Слишком много неудачных попыток. Попробуйте через 15 минут.");
  const user = await verifyLoginCode(phone, code);
  await finishLoginAttempt(attemptId, !!user);
  if (!user) throw new ApiError(401, "invalid_code", "Неверный или устаревший код");

  const issued = await issueSession(user.id, { passwordResetUntil: new Date(Date.now() + PASSWORD_RESET_WINDOW_MS) }, meta);
  return json(await tokenResponse(issued, await saveLocale(user, body.locale)));
});
