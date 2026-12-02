import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
import { codeChannels, requestLoginCode, TEST_PHONE_ERROR } from "@/lib/login-code";
import { phoneConfirmationRequired } from "@/lib/registration";
import { ApiError, api, json, readBody, requestMetaOf } from "@/lib/api/http";

// Нужен ли код при регистрации и какими способами его можно получить
export const GET = api(async () => {
  const c = codeChannels();
  return json({ required: phoneConfirmationRequired(), telegram: !!c.telegram, sms: !!c.sms });
});

const schema = z.object({
  phone: z.string().trim().min(1, "Введите телефон"),
  channel: z.enum(["TELEGRAM", "SMS"]).optional(),
});

// Код подтверждения номера для регистрации. TELEGRAM: открыть botUrl, нажать Start и
// «Поделиться номером» — бот пришлёт код. Занятый номер — 409 phone_taken (тогда вход).
export const POST = api(async (req) => {
  const body = await readBody(req, schema);
  const phone = normalizePhone(body.phone);
  if (!phone) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { phone: ["Телефон в формате +998 90 123-45-67"] });
  const channels = codeChannels();
  const channel = body.channel ?? (channels.telegram ? "TELEGRAM" : "SMS");
  const r = await requestLoginCode(phone, channel, requestMetaOf(req).ip, "REGISTER");
  if (!r.ok) {
    if (r.retryInSec) throw new ApiError(429, "retry_later", r.error, { n: r.retryInSec });
    if (r.error === "Этот способ получения кода не настроен") throw new ApiError(400, "channel_unavailable", r.error);
    if (r.error === TEST_PHONE_ERROR) throw new ApiError(400, "test_phone", r.error);
    if (r.error === "Этот телефон уже зарегистрирован. Войдите, чтобы продолжить.") throw new ApiError(409, "phone_taken", r.error, undefined, { phone: [r.error] });
    if (r.error === "Слишком много запросов кода. Попробуйте через час.") throw new ApiError(429, "too_many_requests", r.error);
    throw new ApiError(503, "send_failed", r.error);
  }
  return json({ phone, channel, botUrl: r.botUrl, retryAfterSec: 60 });
});
