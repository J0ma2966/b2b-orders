import { courierAuth } from "@/lib/api/auth";
import { api, json } from "@/lib/api/http";
import { cashView } from "@/lib/api/courier";

// Касса доставщика: наличные на руках, наличные заказы и сдачи поставщику
export const GET = api(async (req) => {
  const ctx = await courierAuth(req);
  return json(await cashView(ctx));
});
