import { z } from "zod";
import { saveCourierSchedule } from "@/lib/delivery-schedule";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { territoryView } from "@/lib/api/supplier-more";

const schema = z.object({
  // Все районы доставщика с днями (1 — пн … 7 — вс; пусто — закреплён без дней). Не названные районы с него снимаются.
  places: z.array(z.object({ territoryId: z.string().min(1), weekdays: z.array(z.number().int().min(1, "День от 1 до 7").max(7, "День от 1 до 7")).max(7) })).max(500),
});

// Районы и дни одного доставщика (id — из GET /supplier/couriers). Остальные доставщики не меняются.
export const PUT = api(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const changed = await saveCourierSchedule({ role: ctx.membership.role, supplier: ctx.supplier, userId: ctx.user.id }, id, body.places);
  return json({ changed: changed > 0, ...(await territoryView(ctx, tOf(req))) });
});
