import { z } from "zod";
import { db } from "@/lib/db";
import { saveSchedule } from "@/lib/delivery-schedule";
import { saveOrderTerms } from "@/lib/supplier-settings";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { territoryView } from "@/lib/api/supplier-more";

const day = z.number().int().min(1, "День от 1 до 7").max(7, "День от 1 до 7");
const schema = z.object({
  // Строки переданных районов заменяют их расписание целиком. courierId null — дни района без доставщика.
  rows: z
    .array(z.object({ territoryId: z.string().min(1), courierId: z.string().min(1).nullable(), weekdays: z.array(day).max(7) }))
    .max(2000),
  // Необязательно: приём заказов до часа (1–23), null — можно на сегодня
  orderCutoffHour: z.number().int("Час от 1 до 23").min(1, "Час от 1 до 23").max(23, "Час от 1 до 23").nullable().optional(),
});

// Шаг 3: дни выезда доставщиков по районам. Один день района — у одного доставщика, иначе 400.
export const PUT = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, schema);
  const actor = { role: ctx.membership.role, supplier: ctx.supplier, userId: ctx.user.id };
  let changed = await saveSchedule(actor, body.rows);
  if (body.orderCutoffHour !== undefined) {
    const s = await db.supplier.findUniqueOrThrow({ where: { id: ctx.supplier.id } });
    changed += await saveOrderTerms(
      { ...actor, supplier: s },
      { minOrderTotal: s.minOrderTotal === null ? null : Number(s.minOrderTotal), orderCutoffHour: body.orderCutoffHour, creditOverLimitBlock: s.creditOverLimitBlock, skipAssembly: s.skipAssembly },
    );
  }
  return json({ changed: changed > 0, ...(await territoryView(ctx, tOf(req))) });
});
