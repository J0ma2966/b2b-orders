import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf } from "@/lib/api/http";
import { reportView } from "@/lib/api/supplier-office";

// Отчёт поставщика за период: продажи, деньги, товары, доставка, замены.
// ?period=day|week|month|quarter|year|custom (для custom — from и to, ГГГГ-ММ-ДД), по времени Ташкента.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  const q = queryOf(req);
  return json(await reportView(ctx, { period: q.str("period"), from: q.str("from"), to: q.str("to") }));
});
