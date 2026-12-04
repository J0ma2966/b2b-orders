import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
import { codeChannels, requestLoginCode, TEST_PHONE_ERROR } from "@/lib/login-code";
import { ApiError, api, json, readBody, requestMetaOf } from "@/lib/api/http";

const schema = z.object({
  phone: z.string().trim().min(1, "Введите телефон"),
  channel: z.enum(["TELEGRAM", "SMS"]).default("TELEGRAM"),
  // true — код для «Забыли пароль?» (SMS уйдёт с текстом про сброс пароля)
  reset: z.boolean().optional(),
});

// Какие способы получения кода включены на сервере
export const GET = api(async () => {
  const c = codeChannels();
  return json({ telegram: !!c.telegram, sms: !!c.sms });
});

// Запрос кода входа (Telegram-бот или SMS). Ответ одинаковый для любого номера,
// чтобы по нему нельзя было узнать, зарегистрирован ли номер.
export const POST = api(async (req) => {
  const body = await readBody(req, schema);
  const phone = normalizePhone(body.phone);
  if (!phone) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { phone: ["Телефон в формате +998 90 123-45-67"] });
  const r = await requestLoginCode(phone, body.channel, requestMetaOf(req).ip, "LOGIN", { reset: body.reset });
  if (!r.ok) {
    if (r.retryInSec) throw new ApiError(429, "retry_later", r.error, { n: r.retryInSec });
    if (r.error === "Этот способ получения кода не настроен") throw new ApiError(400, "channel_unavailable", r.error);
    if (r.error === TEST_PHONE_ERROR) throw new ApiError(400, "test_phone", r.error);
    if (r.error === "Слишком много запросов кода. Попробуйте через час.") throw new ApiError(429, "too_many_requests", r.error);
    throw new ApiError(503, "send_failed", r.error);
  }
  // botUrl — ссылка на бота: открыть её, нажать Start (в первый раз — «Поделиться номером»)
  return json({ phone, channel: body.channel, botUrl: r.botUrl, retryAfterSec: 60 });
});
