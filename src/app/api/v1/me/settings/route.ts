import { z } from "zod";
import { db } from "@/lib/db";
import { apiAuth } from "@/lib/api/auth";
import { api, json, readBody } from "@/lib/api/http";
import { buildMe } from "@/lib/api/me";

const schema = z.object({
  // Push-уведомления на телефоны этого человека
  pushEnabled: z.boolean().optional(),
  // Уведомления о заказах и оплатах в чат Telegram-бота
  telegramNotify: z.boolean().optional(),
});

// Настройки уведомлений (как переключатели в «Настройках» на сайте). Повтор безопасен.
export const PUT = api(async (req) => {
  const auth = await apiAuth(req);
  const body = await readBody(req, schema);
  const user = Object.keys(body).length ? await db.user.update({ where: { id: auth.user.id }, data: body }) : auth.user;
  return json(await buildMe({ ...auth, user }));
});
