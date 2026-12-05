import "server-only";
import { botCall, telegramBotConfigured } from "@/lib/code-senders";
import { appBotConfigured, sendAppBotMessage } from "@/lib/telegram-app-bot";
import { appBaseUrl, APP_TEXT, notificationText, openButton, webAppUrl } from "@/lib/telegram-app-core";

// Куда идут уведомления: отдельный бот программы, если настроен, иначе — бот входа (как раньше)
export const telegramNotifyBot = (): "app" | "login" | null =>
  appBaseUrl() === null ? null : appBotConfigured() ? "app" : telegramBotConfigured() ? "login" : null;
export const telegramNotifyConfigured = () => telegramNotifyBot() !== null;

// Чат, куда слать уведомления этому человеку
export function telegramNotifyChat(user: { telegramChatId: string | null; telegramAppChatId: string | null }) {
  const bot = telegramNotifyBot();
  return bot === "app" ? user.telegramAppChatId : bot === "login" ? user.telegramChatId : null;
}

// Уведомление в чат бота с кнопкой, которая открывает нужную страницу сайта внутри Telegram.
// Ошибки (человек остановил бота, чат удалён) не мешают остальным уведомлениям.
export async function sendTelegramNotification(chatId: string, text: { title: string; body: string | null }, link: string | null, button: string) {
  const base = appBaseUrl();
  const bot = telegramNotifyBot();
  if (!base || !bot) return;
  const payload = {
    text: notificationText(text.title, text.body),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: openButton(button, webAppUrl(base, link)),
  };
  if (bot === "app") return sendAppBotMessage(chatId, payload);
  try {
    await botCall("sendMessage", { chat_id: chatId, ...payload });
  } catch (e) {
    console.warn("[telegram-notify]", e instanceof Error ? e.message : e);
  }
}

export { APP_TEXT };
