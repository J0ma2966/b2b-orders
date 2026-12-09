import { shopAuth } from "@/lib/api/auth";
import { api, json } from "@/lib/api/http";
import { deliveryDaysView } from "@/lib/api/shop";

// «Дни доставки»: ближайшие 7 дней — какие поставщики приезжают в район магазина и можно ли
// ещё заказать на этот день; плюс каждый поставщик со своими днями и ближайшей датой.
export const GET = api(async (req) => {
  const ctx = await shopAuth(req);
  return json(await deliveryDaysView(ctx));
});
