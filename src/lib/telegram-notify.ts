import "server-only";
import { botCall, telegramBotConfigured } from "@/lib/code-senders";
import { appBaseUrl, APP_TEXT, notificationText, openButton, webAppUrl } from "@/lib/telegram-app-core";

export const telegramNotifyConfigured = () => telegramBotConfigured() && appBaseUrl() !== null;

// Уведомление в чат бота входа с кнопкой, которая открывает нужную страницу сайта внутри Telegram.
// Ошибки (человек остановил бота, чат удалён) не мешают остальным уведомлениям.
export async function sendTelegramNotification(chatId: string, text: { title: string; body: string | null }, link: string | null, button: string) {
  const base = appBaseUrl();
  if (!base) return;
  try {
    await botCall("sendMessage", {
      chat_id: chatId,
      text: notificationText(text.title, text.body),
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: openButton(button, webAppUrl(base, link)),
    });
  } catch (e) {
    console.warn("[telegram-notify]", e instanceof Error ? e.message : e);
  }
}

export { APP_TEXT };
