import { db } from "@/lib/db";
import { supplierForShop } from "@/lib/shop-catalog";
import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, json } from "@/lib/api/http";

type Ctx = RouteContext<"/api/v1/shop/favorites/[productId]">;

// «Мои товары»: добавить (PUT) или убрать (DELETE). Повторный вызов ничего не меняет.
export const PUT = api<Ctx>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  const { productId } = await params;
  const product = await db.product.findUnique({ where: { id: productId }, select: { supplierId: true } });
  if (!product || !(await supplierForShop(ctx.shop.territoryId, product.supplierId))) throw new ApiError(404, "not_found", "Товар не найден");
  await db.favoriteProduct.upsert({ where: { shopId_productId: { shopId: ctx.shop.id, productId } }, update: {}, create: { shopId: ctx.shop.id, productId } });
  return json({ ok: true, favorite: true });
});

export const DELETE = api<Ctx>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  await db.favoriteProduct.deleteMany({ where: { shopId: ctx.shop.id, productId: (await params).productId } });
  return json({ ok: true, favorite: false });
});
