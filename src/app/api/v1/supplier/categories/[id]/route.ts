import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";
import { categoriesView } from "@/lib/api/supplier-catalog";

const schema = z.object({ name: z.string().trim().min(1, "Введите название").max(100).optional(), archived: z.boolean().optional() });

// Переименовать категорию, убрать в архив или вернуть
export const PUT = api<RouteContext<"/api/v1/supplier/categories/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const cat = await db.category.findUnique({ where: { id } });
  if (!cat || cat.supplierId !== ctx.supplier.id) throw new ApiError(404, "not_found", "Категория не найдена");
  if (body.name && body.name !== cat.name) {
    const dup = await db.category.findFirst({ where: { supplierId: ctx.supplier.id, name: body.name, NOT: { id } } });
    if (dup) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { name: ["Такая категория уже есть"] });
    await db.category.update({ where: { id }, data: { name: body.name } });
    await writeAudit({ entity: "Category", entityId: id, action: "update", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: "name", old: cat.name, new: body.name }] });
  }
  if (body.archived !== undefined && body.archived !== cat.isArchived) {
    await db.category.update({ where: { id }, data: { isArchived: body.archived } });
    await writeAudit({ entity: "Category", entityId: id, action: body.archived ? "archive" : "restore", actorRole: ctx.actorRole, supplierId: ctx.supplier.id });
  }
  return json({ categories: await categoriesView(ctx) });
});
