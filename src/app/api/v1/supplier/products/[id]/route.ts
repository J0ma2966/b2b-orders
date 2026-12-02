import { db } from "@/lib/db";
import { diffFields, writeAudit } from "@/lib/audit";
import { nextSku } from "@/lib/sku";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { checkCategory, MAX_PHOTOS, ownProduct, productView, readProductBody, savePhotos, updateProductInput } from "@/lib/api/supplier-catalog";

export const GET = api<RouteContext<"/api/v1/supplier/products/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  return json({ product: await productView(ctx, (await params).id, tOf(req)) });
});

// Изменить товар: только переданные поля. archived: true убирает товар из каталога без потери
// истории, false — возвращает. Новые фото добавляются к имеющимся (multipart, поле photos).
// Запрос задаёт итог, поэтому его можно повторять (кроме добавления фото).
export const PUT = api<RouteContext<"/api/v1/supplier/products/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const product = await ownProduct(ctx, id);
  const { data, photos } = await readProductBody(req, updateProductInput);
  await checkCategory(ctx, data.categoryId);
  const { archived, removePhotos, ...fields } = data;
  const remove = new Set(removePhotos.map((p) => p.replace(/^\/files\//, "")));
  const added = await savePhotos(photos);
  const photoPaths = [...product.photoPaths.filter((p) => !remove.has(p)), ...added].slice(0, MAX_PHOTOS);
  const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  // У старого товара без артикула — присваиваем автоматический
  const next = { ...set, sku: product.sku ?? (await nextSku(db, ctx.supplier.id)), photoPaths };
  const changes = diffFields(product as unknown as Record<string, unknown>, next, Object.keys(next));
  const archivedAt = archived === undefined || archived === !!product.archivedAt ? undefined : archived ? new Date() : null;
  if (changes.length > 0 || archivedAt !== undefined) {
    await db.product.update({ where: { id }, data: { ...next, ...(archivedAt !== undefined && { archivedAt }) } });
    if (changes.length > 0) await writeAudit({ entity: "Product", entityId: id, action: "update", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes });
    if (archivedAt !== undefined) await writeAudit({ entity: "Product", entityId: id, action: archivedAt ? "archive" : "restore", actorRole: ctx.actorRole, supplierId: ctx.supplier.id });
  }
  return json({ product: await productView(ctx, id, tOf(req)) });
});
