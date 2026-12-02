import { deleteSessionByToken } from "@/lib/auth/session";
import { bearerToken } from "@/lib/api/auth";
import { api, json } from "@/lib/api/http";

// Выход: токен перестаёт действовать, токены push этого устройства удаляются вместе с сессией
export const POST = api(async (req) => {
  const token = bearerToken(req);
  if (token) await deleteSessionByToken(token);
  return json({ ok: true });
});
