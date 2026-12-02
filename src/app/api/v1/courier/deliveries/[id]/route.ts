import { courierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { deliveryView } from "@/lib/api/courier";

export const GET = api<RouteContext<"/api/v1/courier/deliveries/[id]">>(async (req, { params }) => {
  const ctx = await courierAuth(req);
  return json({ delivery: await deliveryView(ctx, (await params).id, tOf(req)) });
});
