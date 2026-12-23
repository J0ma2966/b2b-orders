import Link from "next/link";
import { applyDealerPrices, shopDealerMarkups } from "@/lib/dealer-price";
import { notFound } from "next/navigation";
import { cn } from "@/components/ui";
import { db } from "@/lib/db";
import { requireShop } from "@/lib/auth/current";
import { formatQty, unitName } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { cartQtyByUnit, favoriteIds, sameProductElsewhere, shopVisibleProduct, shopVisibleUnits, supplierForShop } from "@/lib/shop-catalog";
import { availableSuppliersForShop } from "@/lib/territory";
import { Scale } from "lucide-react";
import { fileUrl } from "@/lib/storage-url";
import { allowsFraction } from "@/lib/order-core";
import { FavoriteButton, ProductBuy, type BuyUnit } from "@/components/orders/shop-forms";
import { Avatar, BackButton, initials, tileColor } from "@/components/shop/ui";
import { ProductGallery } from "@/components/shop/product-gallery";

export default async function ShopProductPage({ params }: PageProps<"/shop/suppliers/[id]/products/[productId]">) {
  const [ctx, t] = await Promise.all([requireShop(), getT()]);
  const { id, productId } = await params;
  if (ctx.shop.isBlocked) notFound();
  const supplier = await supplierForShop(ctx.shop.territoryId, id);
  if (!supplier) notFound();
  const product = await db.product.findFirst({
    where: { id: productId, ...shopVisibleProduct(supplier.id) },
    include: { units: shopVisibleUnits, category: true },
  });
  if (!product) notFound();
  // В районе дилера — цена дилера
  applyDealerPrices([product], await shopDealerMarkups(ctx.shop.id, [supplier.id]));
  const attrs = Array.isArray(product.attributes) ? (product.attributes as { name: string; value: string }[]) : [];
  const [inCart, favs, area] = await Promise.all([
    cartQtyByUnit(ctx.shop.id, product.units.map((u) => u.id)),
    favoriteIds(ctx.shop.id, [product.id]),
    availableSuppliersForShop(ctx.shop.territoryId),
  ]);
  // Кнопка «Сравнить» — только если такой товар есть у других поставщиков района
  const similar = await sameProductElsewhere(ctx.shop.id, area.map((s) => s.id), product);
  const photos = product.photoPaths.map((p) => fileUrl(p)!);
  const main = product.units[0];
  const units: BuyUnit[] = product.units.map((u) => {
    const base = u.baseUnitId ? product.units.find((b) => b.id === u.baseUnitId) : null;
    const label = t(unitName(u));
    return {
      id: u.id,
      label: base && u.baseQty ? t("{unit} по {n} {base}", { unit: label, n: formatQty(u.baseQty), base: t(unitName(base)) }) : label,
      price: Number(u.price),
      priceText: t.money(u.price),
      avail: Math.max(0, Number(u.physicalQty) - Number(u.reservedQty)),
      inCart: inCart.get(u.id) ?? 0,
      fraction: allowsFraction(u.kind),
      min: Number(u.minOrderQty),
    };
  });
  const facts = [
    ["Категория", product.category?.name],
    ["Бренд", product.brand],
    ["Вес", product.weightKg ? `${formatQty(product.weightKg)} ${t("кг")}` : null],
    ...attrs.map((a) => [a.name, a.value || t("да")]),
  ].filter((f): f is [string, string] => !!f[1]);
  const base = `/shop/suppliers/${supplier.id}`;
  return (
    <div className="space-y-5 md:mx-auto md:max-w-2xl">
      <section
        className={cn(
          "relative -mx-4 -mt-[max(1.25rem,env(safe-area-inset-top))] overflow-hidden rounded-b-[2rem] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5 md:mx-0 md:mt-0 md:rounded-[2rem] md:pt-4",
          tileColor(supplier.displayName),
        )}
      >
        <div className="relative z-10 flex items-center justify-between pt-2">
          <BackButton href={base} label={t("Назад")} />
          <FavoriteButton productId={product.id} on={favs.has(product.id)} label={product.name} heart />
        </div>
        <ProductGallery
          photos={photos}
          fallback={<span className="font-display text-6xl font-bold text-night/40">{initials(product.name)}</span>}
        />
        <Link href={base} className="mt-3 inline-flex items-center gap-2 rounded-full bg-night py-1.5 pr-4 pl-1.5 text-sm font-bold text-white">
          <Avatar name={supplier.displayName} className="size-8 rounded-full text-[11px]" />
          {supplier.displayName}
        </Link>
      </section>

      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[1.75rem] leading-tight font-bold tracking-tight">{product.name}</h1>
          {product.description && <p className="mt-1 line-clamp-2 text-gray-500">{product.description}</p>}
        </div>
        {main && (
          <div className="shrink-0 text-right">
            <div className="font-display text-[1.75rem] leading-tight font-bold tabular-nums">{t.money(main.price).replace(/\s\S+$/, "")}</div>
            <div className="text-sm font-semibold text-gray-500">{t.money(0).replace(/^0\s/, "")} / {t(unitName(main))}</div>
          </div>
        )}
      </div>

      <ProductBuy supplierId={supplier.id} units={units} canOrder={!supplier.ordersDisabled} />

      {similar.length > 0 && (
        <Link
          href={`/shop/compare/${product.id}`}
          data-testid="compare-link"
          className="flex min-h-12 items-center justify-center gap-2 rounded-[1.25rem] border border-black/15 bg-surface px-4 text-[15px] font-semibold"
        >
          <Scale className="size-5" aria-hidden />
          {t("Сравнить у других поставщиков ({n})", { n: similar.length })}
        </Link>
      )}

      {facts.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {facts.map(([k, v]) => (
            <div key={k} className="rounded-[1.25rem] bg-surface px-4 py-3">
              <div className="text-sm text-gray-500">{t(k)}</div>
              <div className="font-bold">{v}</div>
            </div>
          ))}
        </div>
      )}
      {product.description && <p className="text-sm whitespace-pre-line text-gray-700">{product.description}</p>}
    </div>
  );
}
