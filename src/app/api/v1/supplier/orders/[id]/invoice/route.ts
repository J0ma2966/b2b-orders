import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { invoiceView } from "@/lib/api/supplier-office";

// Накладная по полученному заказу
export const GET = api<RouteContext<"/api/v1/supplier/orders/[id]/invoice">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  return json({ invoice: await invoiceView((await params).id, { supplierId: ctx.supplier.id }, tOf(req)) });
});
