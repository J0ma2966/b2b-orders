import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { homeView } from "@/lib/api/supplier-home";

// Главная поставщика: выручка за сегодня, заказы по статусам, долги магазинов, «Сделать сейчас».
// До одобрения поставщика — статус заявки (application) и можно ли отправить её повторно.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req, { allowInactive: true });
  return json(await homeView(ctx, ctx.supplier, tOf(req)));
});
