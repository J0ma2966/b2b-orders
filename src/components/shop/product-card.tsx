import Link from "next/link";
import { FavoriteButton, UnitPick, type PickUnit } from "@/components/orders/shop-forms";
import { formatQty, unitName } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { fileUrl } from "@/lib/storage-url";
import { cn } from "@/components/ui";
import { initials, tileColor } from "./ui";
import type { UnitKind } from "@/generated/prisma/enums";

type Unit = {
  id: string;
  kind: UnitKind;
  customName: string;
  price: { toString(): string } | null;
  physicalQty: { toString(): string };
  reservedQty: { toString(): string };
  baseUnitId?: string | null;
  baseQty?: { toString(): string } | null;
  minOrderQty?: { toString(): string } | null;
};
type Product = { id: string; name: string; photoPaths: string[]; units: Unit[] };

// Единицы товара для переключателя: подпись «коробка по 12 шт.», цена, доступно, сколько уже в корзине
async function pickUnits(p: Product, cart?: Map<string, number>): Promise<PickUnit[]> {
  const t = await getT();
  return p.units.map((u) => {
    const unit = t(unitName(u));
    const base = u.baseUnitId ? p.units.find((b) => b.id === u.baseUnitId) : null;
    return {
      id: u.id,
      short: unit,
      label: base && u.baseQty ? t("{unit} по {n} {base}", { unit, n: formatQty(u.baseQty), base: t(unitName(base)) }) : unit,
      priceText: t.money(u.price),
      avail: Number(u.physicalQty) - Number(u.reservedQty),
      inCart: cart?.get(u.id) ?? 0,
      min: Number(u.minOrderQty ?? 0),
    };
  });
}

// Карточка товара на витрине: фото, цена за каждую единицу продажи и кнопка «+» в корзину
export type PromoBadge = { name: string; triggerQty: { toString(): string }; giftQty: { toString(): string }; giftUnitId: string; triggerUnitId: string };

// Короткая надпись акции: «10+1», если подарок — тот же товар, иначе «подарок»
export function promoLabel(p: PromoBadge) {
  return p.giftUnitId === p.triggerUnitId ? `${formatQty(p.triggerQty)}+${formatQty(p.giftQty)}` : null;
}

export async function ProductCard({
  p,
  supplierId,
  href,
  canOrder = true,
  promos,
  favorite,
  supplier,
  cart,
  prefer,
  note,
}: {
  p: Product;
  supplierId: string;
  href: string;
  canOrder?: boolean;
  promos?: Map<string, PromoBadge>;
  favorite?: boolean;
  // «Пора заказать»: какую единицу выбрать сразу и подпись «обычно раз в 7 дн.»
  prefer?: string;
  note?: string;
  // В ленте на главной — у какого поставщика товар
  supplier?: { name: string; href: string };
  // Сколько каждой единицы уже в корзине (счётчик «− N +»)
  cart?: Map<string, number>;
}) {
  const t = await getT();
  const photo = fileUrl(p.photoPaths[0]);
  const promo = p.units.map((u) => promos?.get(u.id)).find(Boolean);
  return (
    <div className="relative flex flex-col overflow-hidden rounded-[1.5rem] bg-surface">
      {promo && (
        <span title={promo.name} className="absolute top-2 left-2 z-[1] rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-on-accent shadow-sm">
          🎁 {promoLabel(promo) ? t("Акция {n}", { n: promoLabel(promo) }) : t("Подарок")}
        </span>
      )}
      {favorite !== undefined && (
        <div className="absolute top-2 right-2 z-[1]">
          <FavoriteButton productId={p.id} on={favorite} label={p.name} />
        </div>
      )}
      <Link href={href} className="group block">
        {photo ? (
          <div className="relative aspect-[4/3] w-full bg-white">
            <img src={photo} alt="" className="absolute inset-0 size-full object-contain p-2 transition-transform group-hover:scale-[1.02]" />
          </div>
        ) : (
          <div className="grid aspect-[4/3] w-full place-items-center bg-brand-50 font-display text-3xl font-semibold text-brand-600/40" aria-hidden>
            {p.name.slice(0, 1)}
          </div>
        )}
        <div className="line-clamp-2 min-h-10 px-3 pt-2.5 text-sm leading-5 font-medium group-hover:text-brand-700">{p.name}</div>
      </Link>
      {supplier && (
        <Link href={supplier.href} className="truncate px-3 pt-1 text-xs text-gray-500 hover:text-brand-700">
          {supplier.name}
        </Link>
      )}
      {note && <div className="px-3 pt-1.5 text-xs font-semibold text-amber-800">{note}</div>}
      <div className="mt-auto px-3 pt-2 pb-3">
        <UnitPick supplierId={supplierId} name={p.name} units={await pickUnits(p, cart)} canOrder={canOrder} prefer={prefer} />
      </div>
    </div>
  );
}

// Строка товара в каталоге поставщика (телефон, макет): плитка-картинка, название, по каждой единице — цена и счётчик
export async function ProductRow({
  p,
  supplierId,
  href,
  canOrder = true,
  promos,
  cart,
}: {
  p: Product;
  supplierId: string;
  href: string;
  canOrder?: boolean;
  promos?: Map<string, PromoBadge>;
  cart?: Map<string, number>;
}) {
  const photo = fileUrl(p.photoPaths[0]);
  const promo = p.units.map((u) => promos?.get(u.id)).find(Boolean);
  return (
    <div className="flex gap-3 rounded-[1.5rem] bg-surface p-2.5">
      <Link href={href} className={cn("relative grid size-[5.25rem] shrink-0 place-items-center overflow-hidden rounded-2xl md:size-28", !photo && tileColor(p.name))}>
        {photo ? <img src={photo} alt="" className="absolute inset-0 size-full bg-white object-contain p-1" /> : <span className="font-display text-xl font-bold text-night/70">{initials(p.name)}</span>}
        {promo && (
          <span title={promo.name} className="absolute bottom-1 left-1 rounded-full bg-night px-1.5 py-0.5 text-[10px] font-bold text-lime">
            {promoLabel(promo) ?? "🎁"}
          </span>
        )}
      </Link>
      <div className="min-w-0 flex-1 self-center py-0.5">
        <Link href={href} className="line-clamp-2 text-[15px] leading-snug font-bold">{p.name}</Link>
        <div className="mt-1.5">
          <UnitPick supplierId={supplierId} name={p.name} units={await pickUnits(p, cart)} canOrder={canOrder} row />
        </div>
      </div>
    </div>
  );
}
