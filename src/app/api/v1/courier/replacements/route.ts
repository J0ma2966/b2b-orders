import { courierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { replacementsView } from "@/lib/api/courier";

// Задания на замену товара: привезти новый, забрать старый
export const GET = api(async (req) => {
  const ctx = await courierAuth(req);
  return json({ replacements: await replacementsView(ctx, tOf(req)) });
});
