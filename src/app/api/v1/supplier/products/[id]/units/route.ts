import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { applyStock } from "@/lib/stock";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { checkUnitInput, ownProduct, productView, unitInput } from "@/lib/api/supplier-catalog";

// Добавить товару единицу продажи (штука, коробка, кг…) с ценой и начальным остатком
export const POST = api<RouteContext<"/api/v1/supplier/products/[id]/units">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const row = checkUnitInput(await readBody(req, unitInput));
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      const product = await ownProduct(ctx, id);
      if (product.units.some((u) => u.kind === row.kind && u.customName === row.customName)) throw new ApiError(422, "rejected", "Такая единица уже есть у товара");
      await db.$transaction(async (tx) => {
        const unit = await tx.productUnit.create({ data: { productId: id, kind: row.kind, customName: row.customName, price: row.price, sortOrder: product.units.length } });
        if (row.price !== null) await tx.priceHistory.create({ data: { productUnitId: unit.id, oldPrice: null, newPrice: row.price, userId: ctx.user.id } });
        if (row.qty) await applyStock(tx, { unitId: unit.id, type: "INITIAL", qty: row.qty, reason: "Начальный остаток новой единицы" });
        await writeAudit({ entity: "Product", entityId: id, action: "units.update", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: `price:${row.kind}${row.customName ? `:${row.customName}` : ""}`, old: null, new: row.price }] }, tx);
      });
      return { status: 201, body: { product: await productView(ctx, id, tOf(req)) } };
    },
    { required: true },
  );
});
