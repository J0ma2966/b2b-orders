import { shopAuth } from "@/lib/api/auth";
import { api, json, queryOf } from "@/lib/api/http";
import { debtsView } from "@/lib/api/shop";

// Задолженность магазина по каждому поставщику и последние операции. Только владелец.
export const GET = api(async (req) => {
  const ctx = await shopAuth(req, { owner: true });
  return json(await debtsView(ctx, queryOf(req).int("entries", 50, 200)));
});
