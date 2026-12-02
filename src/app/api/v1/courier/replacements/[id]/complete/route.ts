import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { completeReplacement } from "@/lib/replacements";
import { saveImage, UploadError } from "@/lib/storage";
import { courierAuth } from "@/lib/api/auth";
import { ApiError, api, parseFields, readFields, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { replacementsView } from "@/lib/api/courier";

// Замена выполнена: новый товар передан, старый забран. JSON или multipart/form-data
// с фото забранного товара (поле photos, до 4 файлов).
export const POST = api<RouteContext<"/api/v1/courier/replacements/[id]/complete">>(async (req, { params }) => {
  const ctx = await courierAuth(req);
  const { id } = await params;
  const { fields, files } = await readFields(req);
  const d = parseFields(fields, z.object({ comment: z.string().trim().max(1000).optional() }));
  const photos = files("photos");
  if (photos.length > 4) throw new UploadError("Не больше 4 файлов");
  return idempotent(req, ctx.user.id, async () => {
    const r = await db.replacement.findUnique({ where: { id }, select: { supplierId: true } });
    if (!r) throw new ApiError(404, "not_found", "Задание не найдено");
    const paths: string[] = [];
    for (const f of photos) paths.push(await saveImage(f, "returned"));
    await completeReplacement(ctx.user.id, id, d.comment || null, paths);
    await writeAudit({ entity: "Replacement", entityId: id, action: "complete", actorRole: ctx.actorRole, supplierId: r.supplierId, comment: d.comment || null });
    return { status: 200, body: { ok: true, replacements: await replacementsView(ctx, tOf(req)) } };
  });
});
