import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { deliveryView } from "@/lib/api/supplier-home";

// Режим доставки: «сам развожу» (переключается PUT /supplier/team/{memberId} { delivers }),
// кто развозит и сколько у кого заказов в работе
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json(await deliveryView(ctx, tOf(req)));
});
