import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { nextSku } from "@/lib/sku";
import { applyStock } from "@/lib/stock";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, queryOf, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { checkCategory, checkUnitInput, createProductInput, PRODUCTS_PAGE_MAX, productsView, productView, readProductBody, savePhotos } from "@/lib/api/supplier-catalog";

// Товары поставщика с единицами, ценами и остатками. Первая загрузка — страницами,
// дальше ?since=serverTime: только изменившиеся.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  const q = queryOf(req);
  return json(
    await productsView(ctx, { since: q.date("since"), cursor: q.str("cursor"), limit: q.int("limit", 200, PRODUCTS_PAGE_MAX), q: q.str("q"), categoryId: q.str("categoryId"), archived: q.str("archived") === "1" }, tOf(req)),
  );
});

// Новый товар. Ключ Idempotency-Key обязателен: без него повтор запроса создал бы второй товар.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const { data, photos } = await readProductBody(req, createProductInput);
  const units = data.units.map(checkUnitInput);
  const keys = units.map((u) => `${u.kind}:${u.customName}`);
  if (new Set(keys).size !== keys.length) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { units: ["Одна и та же единица указана дважды"] });
  await checkCategory(ctx, data.categoryId);
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      const photoPaths = await savePhotos(photos);
      const fields = { name: data.name, description: data.description, brand: data.brand, categoryId: data.categoryId, weightKg: data.weightKg, attributes: data.attributes, isAvailable: data.isAvailable, allowReplacement: data.allowReplacement };
      const product = await db.$transaction(async (tx) => {
        // Артикул вручную не вводится — присваиваем следующий по порядку
        const sku = await nextSku(tx, ctx.supplier.id);
        const p = await tx.product.create({ data: { ...fields, sku, supplierId: ctx.supplier.id, photoPaths } });
        for (const [i, row] of units.entries()) {
          const unit = await tx.productUnit.create({ data: { productId: p.id, kind: row.kind, customName: row.customName, price: row.price, sortOrder: i } });
          if (row.price !== null) await tx.priceHistory.create({ data: { productUnitId: unit.id, oldPrice: null, newPrice: row.price, userId: ctx.user.id } });
          if (row.qty) await applyStock(tx, { unitId: unit.id, type: "INITIAL", qty: row.qty, reason: "Начальный остаток при создании товара" });
        }
        await writeAudit(
          {
            entity: "Product",
            entityId: p.id,
            action: "create",
            actorRole: ctx.actorRole,
            supplierId: ctx.supplier.id,
            changes: [{ field: "name", old: null, new: p.name }, ...units.map((r) => ({ field: `price:${r.kind}${r.customName ? `:${r.customName}` : ""}`, old: null, new: r.price }))],
          },
          tx,
        );
        return p;
      });
      return { status: 201, body: { product: await productView(ctx, product.id, tOf(req)) } };
    },
    { required: true },
  );
});
