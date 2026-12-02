import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { movementsView, ownUnit } from "@/lib/api/supplier-catalog";

// Журнал остатка единицы товара: приходы, списания, резервы, продажи
export const GET = api<RouteContext<"/api/v1/supplier/units/[id]/movements">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  await ownUnit(ctx, id);
  const q = queryOf(req);
  return json(await movementsView(id, { cursor: q.str("cursor"), limit: q.int("limit", 50, 200) }, tOf(req)));
});
