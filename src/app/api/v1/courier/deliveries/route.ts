import { courierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { deliveriesView } from "@/lib/api/courier";

// Всё на день одним ответом: маршрут с позициями заказов, предстоящие, замены, касса
export const GET = api(async (req) => {
  const ctx = await courierAuth(req);
  return json(await deliveriesView(ctx, tOf(req)));
});
