import { supplierAuth } from "@/lib/api/auth";
import { api, json } from "@/lib/api/http";
import { cashOfficeView } from "@/lib/api/supplier-office";

// Касса доставщиков: у кого сколько наличных на руках и последние сдачи
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json(await cashOfficeView(ctx));
});
