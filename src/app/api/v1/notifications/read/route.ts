import { z } from "zod";
import { apiAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";
import { markNotificationsRead } from "@/lib/api/notifications";

const schema = z.object({ ids: z.array(z.string().min(1)).max(500).optional(), all: z.boolean().optional() });

// Отметить уведомления прочитанными: { ids: [...] } или { all: true }. Повтор безопасен —
// подходит для очереди действий, накопленных без связи.
export const POST = api(async (req) => {
  const auth = await apiAuth(req);
  const body = await readBody(req, schema);
  if (!body.all && !body.ids?.length) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { ids: ["Укажите уведомления или all: true"] });
  return json(await markNotificationsRead(auth.user.id, body));
});
