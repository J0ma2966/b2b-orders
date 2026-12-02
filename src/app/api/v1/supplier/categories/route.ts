import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody } from "@/lib/api/http";
import { categoriesView } from "@/lib/api/supplier-catalog";

export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json({ categories: await categoriesView(ctx) });
});

// Новая категория. Название у поставщика уникально, поэтому повтор запроса вторую не создаёт.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const { name } = await readBody(req, z.object({ name: z.string().trim().min(1, "Введите название").max(100) }));
  let cat = await db.category.findFirst({ where: { supplierId: ctx.supplier.id, name } });
  const created = !cat;
  if (!cat) {
    cat = await db.category.create({ data: { supplierId: ctx.supplier.id, name } });
    await writeAudit({ entity: "Category", entityId: cat.id, action: "create", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: "name", old: null, new: name }] });
  }
  return json({ id: cat.id, created, categories: await categoriesView(ctx) }, created ? 201 : 200);
});
