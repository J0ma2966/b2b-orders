import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { markNotDelivered, reportProblem } from "@/lib/delivery";
import { isProblemReason, problemText, type ProblemReason } from "@/lib/order-core";
import { saveImage, UploadError } from "@/lib/storage";
import { courierAuth } from "@/lib/api/auth";
import { ApiError, api, parseFields, readFields, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { deliveryView } from "@/lib/api/courier";

const schema = z.object({
  // problem — сообщить поставщику и ждать решения; not_delivered — заказ не доставлен, товар возвращается на склад
  kind: z.enum(["problem", "not_delivered"]).default("problem"),
  reason: z.string().refine(isProblemReason, "Выберите причину"),
  note: z.string().trim().max(1000).optional(),
});

// Проблема при доставке. JSON или multipart/form-data с фото (поле photos, до 3 файлов JPG/PNG/WEBP).
export const POST = api<RouteContext<"/api/v1/courier/deliveries/[id]/problem">>(async (req, { params }) => {
  const ctx = await courierAuth(req);
  const { id } = await params;
  const { fields, files } = await readFields(req);
  const d = parseFields(fields, schema);
  const reason = d.reason as ProblemReason;
  const note = d.note || null;
  if (reason === "OTHER" && !note) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { note: ["Опишите, что случилось"] });
  const photos = files("photos");
  if (photos.length > 3) throw new UploadError("Не больше 3 файлов");
  return idempotent(req, ctx.user.id, async () => {
    const order = await db.order.findUnique({ where: { id }, select: { courierId: true, supplierId: true } });
    if (!order || order.courierId !== ctx.user.id) throw new ApiError(404, "not_found", "Заказ не найден");
    const photoPaths = await Promise.all(photos.map((f) => saveImage(f, "problems")));
    if (d.kind === "not_delivered") await markNotDelivered(ctx.user.id, id, { reason, note, photoPaths });
    else await reportProblem(ctx.user.id, id, { reason, note, photoPaths });
    await writeAudit({ entity: "Order", entityId: id, action: d.kind === "not_delivered" ? "delivery.not_delivered" : "delivery.problem", actorRole: ctx.actorRole, supplierId: order.supplierId, comment: problemText(reason, note) });
    return { status: 200, body: { delivery: await deliveryView(ctx, id, tOf(req)) } };
  });
});
