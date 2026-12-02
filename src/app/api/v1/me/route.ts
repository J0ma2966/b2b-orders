import { apiAuth } from "@/lib/api/auth";
import { api, json } from "@/lib/api/http";
import { buildMe } from "@/lib/api/me";

// Профиль, организации и раздел приложения, который нужно открыть
export const GET = api(async (req) => {
  const auth = await apiAuth(req, { allowTempPassword: true });
  return json(await buildMe(auth));
});
