import { z } from "zod";
import { resetRoute, setRouteOrder } from "@/lib/route";
import { courierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { deliveriesView } from "@/lib/api/courier";

// Свой порядок объезда: id заказов «Назначен доставщику» в нужной очерёдности
export const PUT = api(async (req) => {
  const ctx = await courierAuth(req);
  const body = await readBody(req, z.object({ orderIds: z.array(z.string().min(1)).min(1).max(200) }));
  await setRouteOrder(ctx.supplier.id, ctx.user.id, body.orderIds);
  return json(await deliveriesView(ctx, tOf(req)));
});

// Вернуть порядок по расстоянию
export const DELETE = api(async (req) => {
  const ctx = await courierAuth(req);
  await resetRoute(ctx.supplier.id, ctx.user.id);
  return json(await deliveriesView(ctx, tOf(req)));
});
