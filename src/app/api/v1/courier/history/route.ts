import { courierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { HISTORY_PAGE_MAX, historyView } from "@/lib/api/courier";

// Завершённые доставки, новые сверху
export const GET = api(async (req) => {
  const ctx = await courierAuth(req);
  const q = queryOf(req);
  return json(await historyView(ctx, { cursor: q.str("cursor"), limit: q.int("limit", 30, HISTORY_PAGE_MAX) }, tOf(req)));
});
