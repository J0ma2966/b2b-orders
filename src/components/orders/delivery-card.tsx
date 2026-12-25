import Link from "next/link";
import { Navigation, PackageOpen, Phone } from "lucide-react";
import { cn, actionLink } from "@/components/ui";
import { formatQty } from "@/lib/catalog";
import { formatPhone } from "@/lib/phone";
import { ITEM_KIND_LABEL } from "@/lib/order-core";
import { OrderStatusBadge } from "./order-view";
import { OrderComment, OrderFlags } from "./order-notes";
import { ItemPhoto } from "./item-photo";
import { fileUrl } from "@/lib/storage-url";
import { ShopMoneyNote } from "./shop-money";
import type { OrderItemKind, OrderStatus } from "@/generated/prisma/enums";
import { getT } from "@/lib/i18n/server";

type Delivery = {
  id: string;
  number: number | null;
  status: OrderStatus;
  deliveryAddress: string | null;
  deliveryLat: number | null;
  deliveryLng: number | null;
  contactName: string | null;
  contactPhone: string | null;
  deliveryDate: Date | null;
  comment: string | null;
  total: { toString(): string };
  shop: { name: string };
  items: { id: string; productName: string; unitLabel: string; qty: { toString(): string }; kind: OrderItemKind }[];
};

export function mapLinks(lat: number, lng: number) {
  return {
    yandex: `https://yandex.ru/maps/?pt=${lng},${lat}&z=17&l=map`,
    google: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    geo: `geo:${lat},${lng}?q=${lat},${lng}`,
  };
}

const tile = "flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-2.5 text-center text-sm font-semibold";

// Крупные кнопки «позвонить» и «маршрут»: доставщик нажимает их на ходу, часто одной рукой.
// Навигация передаётся во внешние карты (ТЗ п. 29–30).
export function DeliveryActions({ o, open }: { o: Delivery; open?: string }) {
  return <ActionTiles phone={o.contactPhone} lat={o.deliveryLat} lng={o.deliveryLng} open={open} />;
}

export async function ActionTiles({ phone, lat, lng, open }: { phone: string | null; lat: number | null; lng: number | null; open?: string }) {
  const t = await getT();
  const links = lat && lng ? mapLinks(lat, lng) : null;
  return (
    <div className={cn("grid gap-2", open ? "grid-cols-3" : "grid-cols-2")}>
      {phone && (
        <a href={`tel:${phone}`} className={cn(tile, "bg-gray-100 text-ink hover:bg-gray-200")}>
          <Phone className="size-6" strokeWidth={2} aria-hidden />
          {t("Позвонить")}
        </a>
      )}
      {links && (
        <a href={links.yandex} target="_blank" rel="noreferrer" className={cn(tile, "bg-gray-100 text-ink hover:bg-gray-200")}>
          <Navigation className="size-6" strokeWidth={2} aria-hidden />
          {t("Маршрут")}
        </a>
      )}
      {open && (
        <Link href={open} className={cn(tile, "bg-brand-600 text-on-brand hover:bg-brand-500")}>
          <PackageOpen className="size-6" strokeWidth={2} aria-hidden />
          {t("Открыть")}
        </Link>
      )}
    </div>
  );
}

// Главная карточка: доставка, которой доставщик занят сейчас
// balance — счёт магазина у поставщика: меньше нуля — у поставщика деньги магазина
export async function DeliveryHero({ o, replacements = 0, balance = 0 }: { o: Delivery; replacements?: number; balance?: number }) {
  const t = await getT();
  const count = o.items.length;
  return (
    <section className="animate-rise rounded-3xl bg-surface bg-[radial-gradient(120%_80%_at_100%_0%,rgb(255_210_31/0.10),transparent_60%)] p-5 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.5)] ring-2 ring-brand-600">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-500">№{o.number}</span>
        <OrderStatusBadge status={o.status} />
      </div>
      <h2 className="mt-2 text-2xl leading-tight font-bold">{o.shop.name}</h2>
      <p className="mt-1 text-lg leading-snug text-gray-700">{o.deliveryAddress}</p>
      {o.contactName && (
        <p className="mt-1 text-sm text-gray-500">
          {o.contactName}
          {o.contactPhone && `, ${formatPhone(o.contactPhone)}`}
        </p>
      )}
      <ShopMoneyNote balance={balance} viewer="courier" className="mt-3" />
      <OrderComment text={o.comment} className="mt-3" />
      {o.items.some((i) => i.kind === "FORCED") && <OrderFlags forced className="mt-3" />}
      {replacements > 0 && <p className="mt-2 text-sm font-medium text-yellow-700">{t("🔁 Замен для этого магазина: {n}", { n: replacements })}</p>}
      <div className="mt-3 flex items-baseline justify-between text-sm text-gray-500">
        <span>
          {count} {t.plural(count, "позиция", "позиции", "позиций")}
        </span>
        <span className="text-xl font-bold text-ink tabular-nums">{t.money(o.total)}</span>
      </div>
      <div className="mt-4">
        <DeliveryActions o={o} open={`/courier/orders/${o.id}`} />
      </div>
    </section>
  );
}

// Строка очереди: следующие доставки, история
export async function DeliveryRow({
  o,
  balance = 0,
}: {
  balance?: number;
  o: Pick<Delivery, "id" | "number" | "status" | "deliveryAddress" | "deliveryDate" | "total" | "shop"> & { comment?: string | null; items?: { kind: OrderItemKind }[] };
}) {
  const t = await getT();
  return (
    // Название магазина — во всю ширину (не сжимается суммой и статусом), сумма и статус — строкой ниже
    <Link href={`/courier/orders/${o.id}`} className="block rounded-2xl bg-surface px-4 py-3 ring-1 ring-gray-200 hover:ring-brand-600">
      <div className="font-semibold">
        <span className="mr-2 text-sm text-gray-500">№{o.number}</span>
        {o.shop.name}
      </div>
      <div className="truncate text-sm text-gray-500">{o.deliveryAddress}</div>
      {o.deliveryDate && <div className="mt-0.5 text-sm text-gray-500">📅 {t.date(o.deliveryDate)}</div>}
      <OrderFlags comment={o.comment} forced={o.items?.some((i) => i.kind === "FORCED")} />
      <ShopMoneyNote balance={balance} viewer="courier" compact className="mt-1" />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <OrderStatusBadge status={o.status} />
        <span className="font-bold tabular-nums">{t.money(o.total)}</span>
      </div>
    </Link>
  );
}

// Что везти: список позиций крупным шрифтом
export async function DeliveryItems({ items }: { items: (Delivery["items"][number] & { productUnit?: { product: { photoPaths: string[] } } | null })[] }) {
  const t = await getT();
  return (
    <ul className="divide-y divide-gray-200">
      {items.map((i) => (
        <li key={i.id} className="flex items-start gap-3 py-2.5">
          <ItemPhoto src={fileUrl(i.productUnit?.product.photoPaths[0])} name={i.productName} />
          <span className="min-w-0 flex-1 break-words">
            {i.productName}
            {i.kind !== "REGULAR" && (
              <span className={cn("ml-1 rounded px-1.5 py-0.5 text-xs font-semibold", i.kind === "FORCED" ? "bg-red-100 text-red-700" : "bg-green-100 text-green-800")}>{t(ITEM_KIND_LABEL[i.kind])}</span>
            )}
          </span>
          <span className="shrink-0 text-lg font-bold tabular-nums">
            {formatQty(i.qty)} <span className="text-sm font-medium text-gray-500">{t(i.unitLabel)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// Другие карты и координаты — если Яндекс не подходит
export async function OtherMapLinks({ lat, lng }: { lat: number | null; lng: number | null }) {
  const t = await getT();
  if (!lat || !lng) return null;
  const links = mapLinks(lat, lng);
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <a className={actionLink} href={links.google} target="_blank" rel="noreferrer">Google Maps</a>
      <a className={actionLink} href={links.geo}>{t("Навигатор")}</a>
      <span className="text-gray-500 tabular-nums">{t("Координаты: {lat}, {lng}", { lat: lat.toFixed(6), lng: lng.toFixed(6) })}</span>
    </p>
  );
}
