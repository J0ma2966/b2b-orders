import "server-only";
import { botCall, telegramBotConfigured } from "@/lib/code-senders";
import { appBotConfigured, appBotUrl, attachAppChat, sendAppBotMessage } from "@/lib/telegram-app-bot";
import { appBaseUrl, APP_BOT_TEXT, APP_TEXT, notificationText, openButton, urlButton, webAppUrl } from "@/lib/telegram-app-core";

// Куда идут уведомления: отдельный бот программы, если настроен, иначе — бот входа (как раньше)
export const telegramNotifyBot = (): "app" | "login" | null =>
  appBaseUrl() === null ? null : appBotConfigured() ? "app" : telegramBotConfigured() ? "login" : null;
export const telegramNotifyConfigured = () => telegramNotifyBot() !== null;

type TgUser = { id: string; telegramChatId: string | null; telegramAppChatId: string | null };

// Чат, куда слать уведомления этому человеку. Бот программы: его чат, а если человек подключал
// только бот входа — тот же ID (в личном чате ID = ID аккаунта Telegram, одинаковый для всех ботов).
export function telegramNotifyChat(user: Pick<TgUser, "telegramChatId" | "telegramAppChatId">) {
  const bot = telegramNotifyBot();
  return bot === "app" ? (user.telegramAppChatId ?? user.telegramChatId) : bot === "login" ? user.telegramChatId : null;
}

async function loginBotSend(chatId: string, payload: Record<string, unknown>) {
  try {
    await botCall("sendMessage", { chat_id: chatId, ...payload });
    return true;
  } catch (e) {
    console.warn("[telegram-notify]", e instanceof Error ? e.message : e);
    return false;
  }
}

// Уведомление в Telegram с кнопкой, которая открывает нужную страницу сайта внутри Telegram.
// Ошибки (человек остановил бота, чат удалён) не мешают остальным уведомлениям.
//
// Человек, который подключил только бот входа и ни разу не нажал «Старт» в боте программы, раньше
// не получал ничего. Теперь: пробуем бот программы по тому же ID (если человек хоть раз открывал
// его — дойдёт, и чат запоминается), иначе шлём через бот входа с кнопкой «Перейти в бот OptoLink».
export async function sendTelegramNotification(
  user: TgUser,
  text: { title: string; body: string | null },
  link: string | null,
  button: string,
  t: (s: string, p?: Record<string, string>) => string = (s) => s,
) {
  const base = appBaseUrl();
  const bot = telegramNotifyBot();
  if (!base || !bot) return false;
  const payload = {
    text: notificationText(text.title, text.body),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: openButton(button, webAppUrl(base, link)),
  };
  if (bot === "login") return user.telegramChatId ? loginBotSend(user.telegramChatId, payload) : false;

  if (user.telegramAppChatId) return sendAppBotMessage(user.telegramAppChatId, payload);
  if (!user.telegramChatId) return false;
  if (await sendAppBotMessage(user.telegramChatId, payload)) {
    await attachAppChat(user.id, user.telegramChatId).catch(() => null);
    return true;
  }
  if (!telegramBotConfigured()) return false;
  const url = await appBotUrl().catch(() => null);
  const username = url?.replace(/^https:\/\/t\.me\//, "") ?? "";
  return loginBotSend(user.telegramChatId, {
    text: `${payload.text}\n\n${t(APP_BOT_TEXT.moved, { bot: username })}`.slice(0, 4000),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(url ? { reply_markup: urlButton(t(APP_BOT_TEXT.goToApp), url) } : {}),
  });
}

export { APP_TEXT };
