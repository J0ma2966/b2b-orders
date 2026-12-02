import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { createReplacement } from "@/lib/replacements";
import { REPLACEMENT_REASONS } from "@/lib/replacement-core";
import { saveImage, saveVideo, UploadError } from "@/lib/storage";
import { shopAuth } from "@/lib/api/auth";
import { api, json, parseFields, queryOf, readFields, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { REPLACEMENTS_PAGE_MAX, replacementReasons, replacementsView, replacementView } from "@/lib/api/replacements";

// Заявки магазина на замену, новые сверху; ?since= — изменившиеся с прошлой синхронизации.
// reasons — справочник причин для формы.
export const GET = api(async (req) => {
  const ctx = await shopAuth(req);
  const q = queryOf(req);
  const t = tOf(req);
  const view = await replacementsView(ctx, { since: q.date("since"), cursor: q.str("cursor"), limit: q.int("limit", 50, REPLACEMENTS_PAGE_MAX) }, t);
  return json({ ...view, reasons: replacementReasons(t) });
});

const schema = z
  .object({
    orderId: z.string().min(1, "Выберите заказ"),
    orderItemId: z.string().min(1, "Выберите товар"),
    qty: z.coerce.number({ error: "Укажите количество" }).positive("Укажите количество").max(999_999),
    reason: z.string().refine((r) => REPLACEMENT_REASONS.includes(r), "Выберите причину"),
    comment: z.string().trim().max(2000).optional(),
  })
  .refine((d) => d.reason !== "Другое" || !!d.comment, { path: ["comment"], message: "Опишите причину" });

// Новая заявка на замену по позиции полученного заказа. JSON или multipart/form-data
// с фото (photos, до 4) и видео (videos, 1). Обязателен Idempotency-Key: повтор после обрыва
// связи вернёт уже созданную заявку, а не вторую.
export const POST = api(async (req) => {
  const ctx = await shopAuth(req);
  const { fields, files } = await readFields(req);
  const d = parseFields(fields, schema);
  const photos = files("photos");
  const videos = files("videos");
  if (photos.length > 4) throw new UploadError("Не больше 4 файлов");
  if (videos.length > 1) throw new UploadError("Не больше одного видео");
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      const photoPaths: string[] = [];
      for (const f of photos) photoPaths.push(await saveImage(f, "replacements"));
      const videoPaths: string[] = [];
      for (const f of videos) videoPaths.push(await saveVideo(f, "replacements"));
      const r = await createReplacement(ctx.shop.id, { orderId: d.orderId, orderItemId: d.orderItemId, qty: d.qty, reason: d.reason, comment: d.comment || null, photoPaths, videoPaths });
      await writeAudit({ entity: "Replacement", entityId: r.id, action: "create", actorRole: "SHOP", shopId: ctx.shop.id, changes: [{ field: "qty", old: null, new: d.qty }, { field: "reason", old: null, new: d.reason }] });
      return { status: 201, body: { replacement: await replacementView(ctx, r.id, tOf(req)) } };
    },
    { required: true },
  );
});

