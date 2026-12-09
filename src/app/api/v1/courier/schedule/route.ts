import { courierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { courierWeek } from "@/lib/delivery-schedule";

// «Моё расписание»: в какие дни недели (1 — пн … 7 — вс) и в какие районы доставщик выезжает.
// unscheduled — районы, закреплённые без отмеченных дней.
export const GET = api(async (req) => {
  const ctx = await courierAuth(req);
  return json(await courierWeek(ctx.supplier.id, ctx.user.id, tOf(req)));
});
