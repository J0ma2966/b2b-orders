import { db } from "@/lib/db";
import { createTelegramLink } from "@/lib/login-code";
import { apiAuth } from "@/lib/api/auth";
import { ApiError, api, json } from "@/lib/api/http";
import { buildMe } from "@/lib/api/me";

// Привязать Telegram: ссылка на бота входа. Человек открывает её и делится номером — чат
// привязывается к аккаунту (вход по коду и уведомления). Ссылка одноразовая и недолгая.
export const POST = api(async (req) => {
  const auth = await apiAuth(req);
  let url: string | null;
  try {
    url = await createTelegramLink(auth.user.id, auth.user.phone);
  } catch (e) {
    console.error("[telegram-login] link failed", e);
    throw new ApiError(503, "telegram_unavailable", "Не удалось связаться с Telegram. Попробуйте позже.");
  }
  if (!url) throw new ApiError(503, "telegram_not_configured", "Бот для кодов входа не настроен");
  return json({ url });
});

// Отвязать Telegram
export const DELETE = api(async (req) => {
  const auth = await apiAuth(req);
  const user = await db.user.update({ where: { id: auth.user.id }, data: { telegramChatId: null } });
  return json(await buildMe({ ...auth, user }));
});
