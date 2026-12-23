import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireShop } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { applyDealerPrices, shopDealerMarkups } from "@/lib/dealer-price";
import { activePromotions, cartQtyByUnit, sameProductElsewhere, shopVisibleUnits } from "@/lib/shop-catalog";
import { availableSuppliersForShop } from "@/lib/territory";
import { ProductRow } from "@/components/shop/product-card";
import { BackButton } from "@/components/shop/ui";

// «Сравнить у других поставщиков»: этот товар и такие же у других поставщиков района.
// Только список с ценами — без меток «дешевле» и сортировки по цене: магазин выбирает сам (качество тоже важно).
export default async function ComparePage({ params }: PageProps<"/shop/compare/[productId]">) {
  const [ctx, t] = await Promise.all([requireShop(), getT()]);
  const { productId } = await params;
  if (ctx.shop.isBlocked) notFound();
  const area = await availableSuppliersForShop(ctx.shop.territoryId);
  const ids = area.map((s) => s.id);
  const product = await db.product.findFirst({
    where: { id: productId, supplierId: { in: ids }, isAvailable: true, archivedAt: null },
    include: { units: shopVisibleUnits, supplier: { select: { displayName: true } } },
  });
  if (!product) notFound();
  applyDealerPrices([product], await shopDealerMarkups(ctx.shop.id, [product.supplierId]));
  const others = await sameProductElsewhere(ctx.shop.id, ids, product);
  const all = [product, ...others];
  const supplierById = new Map(area.map((s) => [s.id, s]));
  const [inCart, promos] = await Promise.all([cartQtyByUnit(ctx.shop.id, all.flatMap((p) => p.units.map((u) => u.id))), activePromotions(ids)]);
  return (
    <div className="space-y-4 md:mx-auto md:max-w-2xl">
      <BackButton href={`/shop/suppliers/${product.supplierId}/products/${product.id}`} label={t("Назад")} />
      <div>
        <h1 className="font-display text-[1.6rem] leading-tight font-bold tracking-tight">{t("Сравнить у поставщиков")}</h1>
        <p className="mt-1 text-sm text-gray-600">{t("Похожие товары у поставщиков, которые возят в ваш район. Смотрите цену, фасовку и поставщика — выбор за вами.")}</p>
      </div>
      <ul className="space-y-3" data-testid="compare-list">
        {all.map((p) => {
          const s = supplierById.get(p.supplierId);
          return (
            <li key={p.id}>
              <div className="mb-1.5 flex items-center gap-2 px-1 text-sm font-bold">
                <span className="break-words">{p.supplier.displayName}</span>
                {p.id === product.id && <span className="rounded-full border border-black/15 bg-surface px-2 py-0.5 text-xs font-semibold">{t("вы смотрели")}</span>}
              </div>
              <ProductRow p={p} supplierId={p.supplierId} href={`/shop/suppliers/${p.supplierId}/products/${p.id}`} canOrder={!!s && !s.ordersDisabled} promos={promos} cart={inCart} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
