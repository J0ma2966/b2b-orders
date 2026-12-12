"use server";

import { getAuth } from "@/lib/auth/current";
import { appBotConfigured, attachAppChat } from "@/lib/telegram-app-bot";
import { verifyInitData } from "@/lib/telegram-initdata";

// Сайт открыт кнопкой бота программы, человек вошёл в аккаунт — подключаем этот Telegram для
// уведомлений сразу, без «Поделиться номером». Подпись Telegram (initData) проверена токеном бота,
// поэтому чужой ID подставить нельзя. Раньше многие открывали сайт из бота, но уведомления им не
// приходили: номер в боте программы они так и не подтвердили.
export async function linkTelegramWebApp(initData: string): Promise<boolean> {
  if (!appBotConfigured() || typeof initData !== "string") return false;
  const auth = await getAuth();
  // Под «действием от имени» супер-админа чужой аккаунт не трогаем
  if (!auth || auth.isImpersonating || auth.realUser.status !== "ACTIVE") return false;
  const chatId = verifyInitData(initData, process.env.TELEGRAM_APP_BOT_TOKEN?.trim() ?? "");
  if (!chatId) return false;
  if (auth.realUser.telegramAppChatId === chatId) return true;
  await attachAppChat(auth.realUser.id, chatId);
  return true;
}
