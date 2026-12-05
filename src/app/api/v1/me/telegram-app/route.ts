import { db } from "@/lib/db";
import { apiAuth } from "@/lib/api/auth";
import { ApiError, api, json } from "@/lib/api/http";
import { buildMe } from "@/lib/api/me";
import { appBotUrl } from "@/lib/telegram-app-bot";

// Бот программы (уведомления о заказах и OptoLink внутри Telegram): ссылка на него. Человек нажимает
// «Старт» — чат подключается сразу, если этот Telegram уже подтвердил номер в боте входа, иначе бот
// просит «Поделиться номером». url = null — отдельный бот не настроен.
export const GET = api(async (req) => {
  const auth = await apiAuth(req);
  let url: string | null;
  try {
    url = await appBotUrl();
  } catch (e) {
    console.error("[telegram-app] getMe failed", e);
    throw new ApiError(503, "telegram_unavailable", "Не удалось связаться с Telegram. Попробуйте позже.");
  }
  return json({ url, linked: !!auth.user.telegramAppChatId });
});

// Отключить бот программы
export const DELETE = api(async (req) => {
  const auth = await apiAuth(req);
  const user = await db.user.update({ where: { id: auth.user.id }, data: { telegramAppChatId: null } });
  return json(await buildMe({ ...auth, user }));
});
