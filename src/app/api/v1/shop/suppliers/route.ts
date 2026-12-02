import { shopAuth } from "@/lib/api/auth";
import { api, json } from "@/lib/api/http";
import { suppliersView } from "@/lib/api/shop";

// Поставщики, доступные магазину по его территории, с условиями заказа
export const GET = api(async (req) => {
  const ctx = await shopAuth(req);
  return json({ suppliers: await suppliersView(ctx) });
});
