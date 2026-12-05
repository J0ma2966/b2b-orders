import { z } from "zod";
import type { ReturnedStatus } from "@/generated/prisma/enums";
import { writeAudit } from "@/lib/audit";
import { setReturnedStatus } from "@/lib/replacements";
import { RETURNED_STATUS_LABEL } from "@/lib/replacement-core";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { returnedItemView } from "@/lib/api/supplier-more";

const schema = z.object({
  status: z.string().refine((s) => s in RETURNED_STATUS_LABEL, "Неизвестный статус"),
  comment: z.string().trim().max(2000).optional(),
});

// Новый статус возвращённого товара: проверен, пригоден, брак, списан, утилизирован или
// возвращён в оборот (BACK_TO_STOCK — товар снова в остатке). Окончательные статусы
// больше не меняются. Повтор с тем же статусом ничего не меняет.
export const PUT = api<RouteContext<"/api/v1/supplier/returned/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const status = body.status as ReturnedStatus;
  const comment = body.comment || null;
  await returnedItemView(ctx, id, tOf(req));
  const before = await setReturnedStatus(ctx.supplier.id, id, status, comment);
  if (before.status !== status) {
    await writeAudit({ entity: "ReturnedItem", entityId: id, action: "status", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, comment, changes: [{ field: "status", old: before.status, new: status }] });
  }
  return json({ item: await returnedItemView(ctx, id, tOf(req)) });
});
