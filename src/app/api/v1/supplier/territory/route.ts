import { z } from "zod";
import { saveTerritories } from "@/lib/supplier-settings";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { territoryView } from "@/lib/api/supplier-more";

// Территория доставки: выбранные регионы/города/районы с днями доставки и закреплённым
// доставщиком. Справочник всех территорий — GET /territories.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json(await territoryView(ctx, tOf(req)));
});

const schema = z.object({ territoryIds: z.array(z.string().min(1)).min(1, "Выберите хотя бы одну территорию доставки").max(500) });

// Задать итоговый список территорий. Оставшиеся сохраняют дни доставки и доставщика.
export const PUT = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, schema);
  const changed = await saveTerritories({ role: ctx.membership.role, supplier: ctx.supplier }, body.territoryIds);
  return json({ changed: changed > 0, ...(await territoryView(ctx, tOf(req))) });
});
