import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { orderView } from "@/lib/api/supplier";

export const GET = api<RouteContext<"/api/v1/supplier/orders/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  return json({ order: await orderView(ctx, (await params).id, tOf(req)) });
});
