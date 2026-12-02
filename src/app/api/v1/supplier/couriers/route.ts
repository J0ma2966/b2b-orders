import { supplierAuth } from "@/lib/api/auth";
import { api, json } from "@/lib/api/http";
import { couriersView } from "@/lib/api/supplier";

// Кто может везти заказы: доставщики и те из владельцев/администраторов, кто развозит сам
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json({ couriers: await couriersView(ctx) });
});
