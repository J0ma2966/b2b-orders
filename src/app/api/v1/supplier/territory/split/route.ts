import { z } from "zod";
import { saveCourierSplit } from "@/lib/delivery-schedule";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { territoryView } from "@/lib/api/supplier-more";

const schema = z.object({
  territories: z
    .array(z.object({ territoryId: z.string().min(1), courierIds: z.array(z.string().min(1)).max(100) }))
    .min(1)
    .max(500),
});

// Шаг 2: какие доставщики ездят в район. Меняются только переданные районы; снятый доставщик теряет дни района.
export const PUT = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, schema);
  const changed = await saveCourierSplit({ role: ctx.membership.role, supplier: ctx.supplier, userId: ctx.user.id }, body.territories);
  return json({ changed: changed > 0, ...(await territoryView(ctx, tOf(req))) });
});
