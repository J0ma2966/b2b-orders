import { z } from "zod";
import { saveTerritoryTerms } from "@/lib/supplier-settings";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { territoryView } from "@/lib/api/supplier-more";

const schema = z.object({
  territories: z
    .array(
      z.object({
        territoryId: z.string().min(1),
        // 1 — понедельник … 7 — воскресенье; пусто — каждый день
        weekdays: z.array(z.number().int().min(1, "День от 1 до 7").max(7, "День от 1 до 7")).max(7),
        // Закреплённый доставщик (id из couriers); null — не закреплён
        courierId: z.string().min(1).nullable(),
      }),
    )
    .min(1)
    .max(500),
});

// Дни доставки и закреплённый доставщик по территориям. Меняются только переданные.
export const PUT = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, schema);
  const changed = await saveTerritoryTerms({ role: ctx.membership.role, supplier: ctx.supplier }, body.territories);
  return json({ changed: changed > 0, ...(await territoryView(ctx, tOf(req))) });
});
