import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { mapView } from "@/lib/api/supplier-more";

// Карта: офис, магазины с координатами и долгом, заказы в пути, территория доставки
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json(await mapView(ctx, tOf(req)));
});
