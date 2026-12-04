import "server-only";

// Отправка кодов входа: бот Telegram, Telegram Gateway (код от официального аккаунта Telegram
// прямо на номер) и SMS через DevSMS (devsms.uz) или Eskiz (eskiz.uz). Какие способы доступны —
// по переменным в .env; провайдер SMS выбирается SMS_PROVIDER (devsms | eskiz).
import { createHash } from "node:crypto";
import { smsText } from "@/lib/login-code-core";

const env = (k: string) => process.env[k]?.trim() || "";
const TG_API = () => env("TELEGRAM_API") || "https://api.telegram.org";

export const telegramBotConfigured = () => !!env("TELEGRAM_LOGIN_BOT_TOKEN");
export const telegramGatewayConfigured = () => !!env("TELEGRAM_GATEWAY_TOKEN");

// ---- Выбор провайдера SMS ----
// SMS_PROVIDER="devsms" или "eskiz" — явно; пусто — тот, для которого заданы ключи (DevSMS первым).
// Названный провайдер без ключей — SMS выключено: лучше спрятать кнопку, чем слать коды не туда.
export type SmsProvider = "devsms" | "eskiz";
const devsmsReady = () => !!env("DEVSMS_API_TOKEN");
const eskizReady = () => !!(env("ESKIZ_EMAIL") && env("ESKIZ_PASSWORD"));
export function smsProvider(): SmsProvider | null {
  const want = env("SMS_PROVIDER").toLowerCase();
  if (want === "devsms") return devsmsReady() ? "devsms" : null;
  if (want === "eskiz") return eskizReady() ? "eskiz" : null;
  return devsmsReady() ? "devsms" : eskizReady() ? "eskiz" : null;
}
export const smsConfigured = () => smsProvider() !== null;

// Для чего код: от этого зависит шаблон DevSMS (вход, регистрация, сброс пароля)
export type SmsKind = "login" | "register" | "reset";

// Сообщение для Telegram-канала логов: deploy/monitor.sh пересылает строки «[sms-alert] …» из журнала.
// Номера и токены сюда не пишем.
export function smsAlert(kind: string, text: string) {
  console.warn(`[sms-alert] ${kind}: ${text}`);
}

// Gateway важнее бота: код приходит без подключения бота
export function telegramMode(): "gateway" | "bot" | null {
  if (telegramGatewayConfigured()) return "gateway";
  if (telegramBotConfigured()) return "bot";
  return null;
}

async function postJson(url: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string; error?: string } | null;
  return { status: res.status, data };
}

// ---- Бот ----

export async function botCall(method: string, payload: Record<string, unknown>) {
  const token = env("TELEGRAM_LOGIN_BOT_TOKEN");
  if (!token) throw new Error("TELEGRAM_LOGIN_BOT_TOKEN не задан");
  const { status, data } = await postJson(`${TG_API()}/bot${token}/${method}`, payload);
  if (!data?.ok) throw new Error(`Telegram ${method}: ${status} ${data?.description ?? ""}`.trim());
  return data.result;
}

let usernameCache: string | null = null;
export async function botUsername() {
  const fromEnv = env("TELEGRAM_LOGIN_BOT_USERNAME").replace(/^@/, "");
  if (fromEnv) return fromEnv;
  if (!usernameCache) usernameCache = ((await botCall("getMe", {})) as { username: string }).username;
  return usernameCache;
}

export function botSend(chatId: string, text: string, replyMarkup?: Record<string, unknown>) {
  return botCall("sendMessage", { chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) });
}

// ---- Telegram Gateway (https://core.telegram.org/gateway) ----

export async function gatewaySend(phone: string, code: string, ttlSec: number) {
  const { status, data } = await postJson(
    "https://gatewayapi.telegram.org/sendVerificationMessage",
    { phone_number: phone, code, ttl: ttlSec },
    { authorization: `Bearer ${env("TELEGRAM_GATEWAY_TOKEN")}` },
  );
  if (!data?.ok) throw new Error(`Telegram Gateway: ${status} ${data?.error ?? ""}`.trim());
}

// ---- SMS: Eskiz (https://documenter.getpostman.com/view/663428/RzfmES4z) ----

const ESKIZ = () => env("ESKIZ_API") || "https://notify.eskiz.uz/api";
let eskizToken: string | null = null;

async function eskizLogin() {
  const form = new FormData();
  form.set("email", env("ESKIZ_EMAIL"));
  form.set("password", env("ESKIZ_PASSWORD"));
  const res = await fetch(`${ESKIZ()}/auth/login`, { method: "POST", body: form, signal: AbortSignal.timeout(10_000) });
  const data = (await res.json().catch(() => null)) as { data?: { token?: string } } | null;
  if (!res.ok || !data?.data?.token) throw new Error(`Eskiz: вход не удался (${res.status})`);
  eskizToken = data.data.token;
  return eskizToken;
}

async function eskizSend(phone: string, text: string) {
  const send = async (token: string) => {
    const form = new FormData();
    form.set("mobile_phone", phone.replace(/\D/g, ""));
    form.set("message", text);
    form.set("from", env("ESKIZ_FROM") || "4546");
    return fetch(`${ESKIZ()}/message/sms/send`, {
      method: "POST",
      body: form,
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
  };
  let res = await send(eskizToken ?? (await eskizLogin()));
  // Токен Eskiz живёт 30 дней: истёк — входим заново и повторяем один раз
  if (res.status === 401) res = await send(await eskizLogin());
  if (!res.ok) throw new Error(`Eskiz: отправка не удалась (${res.status} ${(await res.text().catch(() => "")).slice(0, 200)})`);
}

// ---- SMS: DevSMS (https://devsms.uz/docs/api) ----
// Коды уходят по «универсальным» шаблонам DevSMS, заранее одобренным операторами: договор,
// ИП и модерация своего текста не нужны. Текст на узбекском, в нём название сервиса и код.

const DEVSMS = () => (env("DEVSMS_API") || "https://devsms.uz/api/v1").replace(/\/+$/, "");
const DEVSMS_TEMPLATE: Record<SmsKind, number> = { reset: 2, register: 3, login: 4 };
export const devsmsServiceName = () => env("DEVSMS_SERVICE_NAME") || "OptoLink";
// Ниже этого остатка (сум) — предупреждение в канал логов. По умолчанию ≈ 50 SMS.
const lowBalance = () => Number(env("SMS_LOW_BALANCE")) || 10_000;

type DevsmsBody = { success?: boolean; message?: string; error?: string; error_code?: string; data?: { balance?: string | number }; meta?: Record<string, unknown> };

async function devsmsCall(path: string, init: RequestInit = {}) {
  const res = await fetch(`${DEVSMS()}${path}`, {
    ...init,
    headers: { accept: "application/json", authorization: `Bearer ${env("DEVSMS_API_TOKEN")}`, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => null)) as DevsmsBody | null;
  return { status: res.status, data };
}

export async function devsmsBalance(): Promise<number | null> {
  const { status, data } = await devsmsCall("/balance");
  const b = Number(data?.data?.balance);
  return status === 200 && Number.isFinite(b) ? b : null;
}

// Баланс проверяем не после каждого SMS, а не чаще раза в 10 минут и не задерживая ответ человеку
let balanceCheckedAt = 0;
function checkBalanceLater() {
  if (Date.now() - balanceCheckedAt < 10 * 60_000) return;
  balanceCheckedAt = Date.now();
  devsmsBalance()
    .then((b) => {
      if (b !== null && b < lowBalance()) smsAlert("low_balance", `на балансе DevSMS осталось ${Math.floor(b)} сум — пополните в devsms.uz (Click/Payme)`);
    })
    .catch(() => {});
}

// DevSMS принимает Idempotency-Key только в виде UUID (иначе 422 validation_failed и SMS не уходит).
// Id записи кода — cuid, поэтому делаем из него постоянный UUID: тот же id — тот же ключ.
export function devsmsIdempotencyKey(key: string) {
  const h = createHash("sha256").update(`optolink-sms:${key}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function devsmsSend(phone: string, code: string, kind: SmsKind, key?: string) {
  const { status, data } = await devsmsCall("/sms", {
    method: "POST",
    // Повтор с тем же ключом не отправит второе SMS и не спишет деньги дважды
    headers: key ? { "idempotency-key": devsmsIdempotencyKey(key) } : {},
    body: JSON.stringify({ phone: phone.replace(/\D/g, ""), otp: { template_type: DEVSMS_TEMPLATE[kind], service_name: devsmsServiceName(), code } }),
  });
  if (status >= 200 && status < 300 && data?.success !== false) {
    checkBalanceLater();
    return;
  }
  const codeName = data?.error_code ?? "";
  const why = (data?.message ?? data?.error ?? "").slice(0, 200);
  // Оператор мог SMS принять: деньги списаны, код может дойти. Не считаем это отказом — иначе код,
  // который человек всё-таки получит, уже не подойдёт.
  if (codeName === "provider_outcome_unknown") {
    smsAlert("unknown", "DevSMS не знает, ушло ли SMS (provider_outcome_unknown) — если повторится, напишите в поддержку DevSMS");
    return;
  }
  if (status === 402 || codeName === "insufficient_balance" || /mablag/i.test(why)) smsAlert("no_balance", "баланс DevSMS закончился — коды по SMS не уходят. Пополните в devsms.uz (Click/Payme)");
  else if (status === 401) smsAlert("auth", "DevSMS не принял токен (DEVSMS_API_TOKEN) — проверьте ключ в devsms.uz → API-ключи");
  else if (codeName === "moderation_rejected" || codeName === "otp_suspended") smsAlert("name", `DevSMS отклонил название «${devsmsServiceName()}» (${codeName}) — поменяйте DEVSMS_SERVICE_NAME`);
  else if (status === 422) smsAlert("failed", `DevSMS не принял запрос (422 ${codeName}: ${why.slice(0, 120)})`);
  else if (status === 403) smsAlert("blocked", `DevSMS отказал (403 ${codeName}) — проверьте аккаунт в devsms.uz`);
  else smsAlert("failed", `DevSMS: ${status} ${codeName}`.trim());
  throw new Error(`DevSMS: отправка не удалась (${status} ${codeName} ${why})`.trim());
}

// Код по SMS через выбранного провайдера. key — ключ записи кода (защита от двойной отправки).
export async function smsSend(phone: string, code: string, kind: SmsKind = "login", key?: string) {
  const provider = smsProvider();
  if (provider === "devsms") return devsmsSend(phone, code, kind, key);
  if (provider === "eskiz") {
    try {
      return await eskizSend(phone, smsText(code));
    } catch (e) {
      smsAlert("failed", e instanceof Error ? e.message.slice(0, 200) : "Eskiz: ошибка отправки");
      throw e;
    }
  }
  throw new Error("SMS не настроено");
}
