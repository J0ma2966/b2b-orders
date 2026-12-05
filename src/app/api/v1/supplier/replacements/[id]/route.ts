import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { supplierReplacementView } from "@/lib/api/supplier-more";

// Карточка заявки на замену: свободный остаток, сумма для зачёта, доставщики и заказы магазина
export const GET = api<RouteContext<"/api/v1/supplier/replacements/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  return json({ replacement: await supplierReplacementView(ctx, id, tOf(req)) });
});
