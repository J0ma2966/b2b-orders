import "server-only";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { parseLocale, translate, type Locale } from "@/lib/i18n/core";
import { BOT_TEXT, parseTgUpdate, type TgUpdate } from "@/lib/login-code-core";
import { APP_BOT_TEXT, APP_TEXT, appBaseUrl, appBotLink, chatIsGone, isAppBotStopped, openButton } from "@/lib/telegram-app-core";

// Отдельный бот программы: сайт внутри Telegram (кнопка меню «OptoLink») и уведомления о заказах.
// Бот входа (TELEGRAM_LOGIN_BOT_TOKEN) при этом шлёт только коды. Настройка на сервере:
//   sudo -u b2b npm run telegram:app -- <токен>

const env = (k: string) => process.env[k]?.trim() || "";
const TG_API = () => env("TELEGRAM_API") || "https://api.telegram.org";

export const appBotConfigured = () => !!env("TELEGRAM_APP_BOT_TOKEN");

export async function appBotCall(method: string, payload: Record<string, unknown>) {
  const token = env("TELEGRAM_APP_BOT_TOKEN");
  if (!token) throw new Error("TELEGRAM_APP_BOT_TOKEN is empty");
  const res = await fetch(`${TG_API()}/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string } | null;
  if (!data?.ok) throw new Error(`Telegram ${method}: ${res.status} ${data?.description ?? ""}`.trim());
  return data.result;
}

let usernameCache: string | null = null;
export async function appBotUsername() {
  const fromEnv = env("TELEGRAM_APP_BOT_USERNAME").replace(/^@/, "");
  if (fromEnv) return fromEnv;
  if (!usernameCache) usernameCache = ((await appBotCall("getMe", {})) as { username: string }).username;
  return usernameCache;
}

// Ссылка на бот программы для профиля и бота входа; null — бот не настроен
export async function appBotUrl() {
  if (!appBotConfigured()) return null;
  return appBotLink(await appBotUsername());
}

const send = (chatId: string, text: string, replyMarkup?: Record<string, unknown>) =>
  appBotCall("sendMessage", { chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) });

const shareKeyboard = (lang: Locale) => ({
  keyboard: [[{ text: translate(lang, BOT_TEXT.shareButton), request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
});
const noKeyboard = { remove_keyboard: true };

async function sendOpen(chatId: string, lang: Locale) {
  const base = appBaseUrl();
  if (!base) return;
  await send(chatId, translate(lang, APP_TEXT.openHint), openButton(translate(lang, APP_TEXT.openButton), `${base}/`));
}

// Подключить чат бота программы к пользователю (один чат — один пользователь)
async function link(chatId: string, user: { id: string; phone: string; locale: string; telegramNotify: boolean }, fallback: Locale) {
  await db.$transaction([
    db.user.updateMany({ where: { telegramAppChatId: chatId, NOT: { id: user.id } }, data: { telegramAppChatId: null } }),
    db.user.update({ where: { id: user.id }, data: { telegramAppChatId: chatId } }),
  ]);
  const lang = (parseLocale(user.locale) ?? fallback) as Locale;
  await send(chatId, translate(lang, APP_BOT_TEXT.linked, { phone: formatPhone(user.phone) }), noKeyboard);
  if (!user.telegramNotify) await send(chatId, translate(lang, APP_BOT_TEXT.notifyOff));
  await sendOpen(chatId, lang);
}

export async function handleAppBotUpdate(update: TgUpdate) {
  // Бота остановили — больше не пишем в этот чат (подключится снова по «Старт»)
  const stopped = isAppBotStopped(update);
  if (stopped) {
    await db.user.updateMany({ where: { telegramAppChatId: stopped }, data: { telegramAppChatId: null } });
    return;
  }
  const msg = parseTgUpdate(update);
  if (!msg) return;
  const t = (lang: Locale, text: string, params?: Record<string, string>) => translate(lang, text, params);

  if (msg.kind === "contact") {
    // Кнопка «Поделиться номером» присылает номер владельца аккаунта Telegram — так номер подтверждён
    if (!msg.own || !msg.phone) return send(msg.chatId, t(msg.lang, BOT_TEXT.notOwn), shareKeyboard(msg.lang));
    const user = await db.user.findUnique({ where: { phone: msg.phone } });
    if (!user || user.status !== "ACTIVE") {
      await send(msg.chatId, t(msg.lang, BOT_TEXT.notRegistered, { phone: formatPhone(msg.phone) }), noKeyboard);
      // Сайт открыть можно и без подключённого номера: там вход или регистрация
      return sendOpen(msg.chatId, msg.lang);
    }
    return link(msg.chatId, user, msg.lang);
  }

  // «Старт» или любое сообщение. Уже подключён — кнопка, открывающая сайт.
  const own = await db.user.findUnique({ where: { telegramAppChatId: msg.chatId } });
  if (own?.status === "ACTIVE") return sendOpen(msg.chatId, (parseLocale(own.locale) ?? msg.lang) as Locale);
  // В личном чате ID чата = ID аккаунта Telegram, одинаковый для всех ботов. Этот Telegram уже
  // подтвердил номер в боте входа — подключаем сразу, без повторного «Поделиться номером».
  const viaLogin = await db.user.findUnique({ where: { telegramChatId: msg.chatId } });
  if (viaLogin?.status === "ACTIVE") return link(msg.chatId, viaLogin, msg.lang);
  await send(msg.chatId, t(msg.lang, msg.kind === "start" ? APP_BOT_TEXT.welcome : APP_BOT_TEXT.askContact), shareKeyboard(msg.lang));
  // Кнопка «Открыть OptoLink» — всем, даже до подключения номера (уведомления придут после него)
  return sendOpen(msg.chatId, msg.lang);
}

// Уведомление в чат бота программы. Чат остановлен/удалён — отвязываем, остальным не мешает.
// true — сообщение доставлено.
export async function sendAppBotMessage(chatId: string, payload: Record<string, unknown>) {
  try {
    await appBotCall("sendMessage", { chat_id: chatId, ...payload });
    return true;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.warn("[telegram-app]", message);
    if (chatIsGone(message)) await db.user.updateMany({ where: { telegramAppChatId: chatId }, data: { telegramAppChatId: null } }).catch(() => null);
    return false;
  }
}

// Подключить чат бота программы к пользователю без сообщений в чат (один чат — один пользователь).
// Нужен, когда известно, что человек уже открыл бота: уведомление дошло до его чата или он открыл
// сайт кнопкой этого бота (подпись Telegram проверена).
export async function attachAppChat(userId: string, chatId: string) {
  await db.$transaction([
    db.user.updateMany({ where: { telegramAppChatId: chatId, NOT: { id: userId } }, data: { telegramAppChatId: null } }),
    db.user.update({ where: { id: userId }, data: { telegramAppChatId: chatId } }),
  ]);
}

// Файл в чат бота программы (sendDocument). Нужен сайту внутри Telegram: встроенное окно
// Telegram не скачивает файлы, поэтому выгрузку присылает бот.
export async function sendAppBotDocument(chatId: string, file: { name: string; bytes: Uint8Array; type: string }, caption?: string) {
  const token = env("TELEGRAM_APP_BOT_TOKEN");
  if (!token) throw new Error("TELEGRAM_APP_BOT_TOKEN is empty");
  const form = new FormData();
  form.set("chat_id", chatId);
  if (caption) form.set("caption", caption.slice(0, 1000));
  form.set("document", new Blob([new Uint8Array(file.bytes)], { type: file.type }), file.name);
  const res = await fetch(`${TG_API()}/bot${token}/sendDocument`, { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  if (!data?.ok) {
    const message = `Telegram sendDocument: ${res.status} ${data?.description ?? ""}`.trim();
    if (chatIsGone(message)) await db.user.updateMany({ where: { telegramAppChatId: chatId }, data: { telegramAppChatId: null } }).catch(() => null);
    throw new Error(message);
  }
}
