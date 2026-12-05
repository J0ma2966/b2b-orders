import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { commissionView } from "@/lib/api/supplier-more";

// Комиссия платформы: ставка, сколько к оплате, начисление за текущий месяц и счета.
// Счёт выставляется 1-го числа за прошлый месяц; оплата вне платформы.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json(await commissionView(ctx, tOf(req)));
});
