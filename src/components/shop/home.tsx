import Link from "next/link";
import { ArrowRight, ArrowUpRight, Bell, CalendarDays, Search, TriangleAlert, Truck } from "lucide-react";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { WEEKDAY_SHORT } from "@/lib/order-core";
import type { shopMoney, shopDeliveries } from "@/lib/shop-today";
import { StatusChip } from "./order-tracker";
import { supplierTermsForShop } from "@/lib/supplier-terms";
import { fileUrl } from "@/lib/storage-url";
import { cn } from "@/components/ui";
import { Avatar, CategoryIcon, initials, tileByIndex } from "./ui";

type Shop = { id: string; name: string; territoryId: string };

// Большая тёмная шапка главной (телефон): магазин и район, язык, уведомления, вопрос дня, поиск и карточка денег
export async function HomeHero({ shop, userId, q, money }: { shop: Shop; userId: string; q: string; money: ShopMoney }) {
  const t = await getT();
  const [territory, unread] = await Promise.all([
    db.territory.findUnique({ where: { id: shop.territoryId }, select: { name: true } }),
    db.notification.count({ where: { userId, readAt: null } }),
  ]);
  // «Что сегодня *закажем*?» — слово между звёздочками выделено
  const [before, word, after] = t("Что сегодня *закажем*?").split("*");

  return (
    <section className="-mx-4 -mt-[max(1.25rem,env(safe-area-inset-top))] rounded-b-[2rem] bg-night px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5 text-white md:hidden">
      <div className="flex items-center gap-3 pt-2">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-lime font-display text-xl font-bold text-night" aria-hidden>
          {initials(shop.name).slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="line-clamp-2 text-[15px] leading-tight font-bold">{shop.name}</div>
          {territory && <div className="truncate text-sm text-white/60">{territory.name}</div>}
        </div>
        <LanguageSwitcher onNight />
        <Link href="/notifications" aria-label={t("Уведомления")} className="relative grid size-12 shrink-0 place-items-center rounded-2xl bg-night-2">
          <Bell className="size-5" aria-hidden />
          {unread > 0 && <span key={unread} className="badge-pop absolute top-2.5 right-3 size-2.5 rounded-full bg-coral ring-2 ring-night-2" />}
        </Link>
      </div>
      <h1 className="mt-6 font-display text-[1.9rem] leading-[1.1] font-bold tracking-tight">
        {before}
        <span className="text-lime">{word}</span>
        {after}
      </h1>
      <form action="/shop" role="search" className="mt-5 flex items-center gap-2 rounded-[1.25rem] bg-night-2 p-1.5 pl-5">
        <input
          name="q"
          type="search"
          defaultValue={q}
          placeholder={t("Товар или поставщик")}
          aria-label={t("Поиск товаров")}
          className="min-w-0 flex-1 bg-transparent py-2 text-base text-white placeholder:text-white/40 focus:outline-none"
        />
        <button className="grid size-11 shrink-0 place-items-center rounded-2xl bg-lime text-night" aria-label={t("Найти")}>
          <Search className="size-5" strokeWidth={2.4} aria-hidden />
        </button>
      </form>
      <MoneyCard money={money} className="mt-3" />
    </section>
  );
}

// Плитки категорий: первая — высокая, остальные — сеткой 2×2, у каждой свой пастельный цвет
export async function CategoryTiles({ categories, hrefFor }: { categories: string[]; hrefFor: (name: string) => string }) {
  const t = await getT();
  if (categories.length === 0) return null;
  const [first, ...rest] = categories.slice(0, 5);
  return (
    <section>
      <h2 className="mb-3 font-display text-xl font-bold">{t("Категории")}</h2>
      <div className="grid grid-cols-[1.2fr_1fr_1fr] gap-2.5">
        <Link href={hrefFor(first)} className={cn("row-span-2 flex min-h-56 flex-col justify-between rounded-[1.5rem] p-4 text-night", tileByIndex(0))}>
          <CategoryIcon name={first} className="size-9" />
          <span className="font-display text-base leading-tight font-bold break-words">{first}</span>
        </Link>
        {rest.map((name, i) => (
          <Link key={name} href={hrefFor(name)} className={cn("flex min-h-[6.75rem] flex-col justify-between rounded-[1.5rem] p-3.5 text-night", tileByIndex(i + 2))}>
            <CategoryIcon name={name} className="size-6" />
            <span className="line-clamp-2 text-sm leading-tight font-bold">{name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

type SupplierRow = { id: string; displayName: string; logoPath: string | null };

// «Вам доставляют»: карточки поставщиков района с днями доставки и минимальной суммой
export async function SupplierStrip({ suppliers, shopTerritoryId }: { suppliers: SupplierRow[]; shopTerritoryId: string }) {
  const t = await getT();
  if (suppliers.length === 0) return null;
  const shown = suppliers.slice(0, 8);
  const terms = await Promise.all(shown.map((s) => supplierTermsForShop(db, s.id, shopTerritoryId)));
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="font-display text-xl font-bold">{t("Вам доставляют")}</h2>
        <span className="flex flex-wrap gap-2">
          <Link href="/shop/delivery-days" className="rounded-full border border-black/15 bg-surface px-3 py-1.5 text-sm font-bold">{t("Дни доставки")}</Link>
          <Link href="/shop/suppliers" className="rounded-full border border-black/15 bg-surface px-3 py-1.5 text-sm font-bold">{t("Все")}</Link>
        </span>
      </div>
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {shown.map((s, i) => {
          const days = terms[i].weekdays;
          return (
            <Link key={s.id} href={`/shop/suppliers/${s.id}`} className="flex w-[17rem] shrink-0 snap-start flex-col gap-4 rounded-[1.5rem] bg-surface p-4">
              <span className="flex items-center gap-3">
                <Avatar name={s.displayName} src={fileUrl(s.logoPath)} className="size-14 text-lg" />
                <span className="min-w-0">
                  <span className="line-clamp-2 font-display text-lg leading-tight font-bold [overflow-wrap:anywhere]">{s.displayName}</span>
                  <span className="block truncate text-sm text-gray-500">
                    {days.length === 0 || days.length === 7 ? t("доставка каждый день") : days.map((d) => t(WEEKDAY_SHORT[d - 1])).join(", ")}
                  </span>
                </span>
              </span>
              <span className="mt-auto flex items-center justify-between gap-2">
                <span className="rounded-full bg-page px-3.5 py-2 text-sm font-semibold tabular-nums">
                  {terms[i].minOrderTotal ? t("Мин. {sum}", { sum: t.money(terms[i].minOrderTotal) }) : t("Без минимума")}
                </span>
                <span className="grid size-11 place-items-center rounded-full bg-night text-lime">
                  <ArrowRight className="size-5" strokeWidth={2.4} aria-hidden />
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

type ShopMoney = Awaited<ReturnType<typeof shopMoney>>;

// Деньги на главной: сколько магазин должен и что просрочено (вместо суммы лимитов всех поставщиков)
export async function MoneyCard({ money, className }: { money: ShopMoney; className?: string }) {
  const t = await getT();
  if (money.debt <= 0 && money.prepaid <= 0) return null;
  const first = money.overdue[0];
  return (
    <Link href="/shop/debts" data-testid="home-money" className={cn("block rounded-[1.25rem] bg-lime px-5 py-3.5 text-night", className)}>
      <span className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{money.debt > 0 ? t("Вы должны поставщикам") : t("Ваши деньги у поставщиков")}</span>
          <span className="block font-display text-2xl font-bold tracking-tight tabular-nums">{t.money(money.debt > 0 ? money.debt : money.prepaid)}</span>
        </span>
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-night text-lime">
          <ArrowUpRight className="size-5" strokeWidth={2.4} aria-hidden />
        </span>
      </span>
      {first ? (
        <span className="mt-2.5 flex items-start gap-2 rounded-xl bg-coral px-3 py-2 text-sm font-semibold text-night">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {money.overdue.length === 1
              ? t("Просрочено {sum} у {name}, {days} дн.", { sum: t.money(first.amount), name: first.supplier.displayName, days: first.days })
              : t("Просрочено {sum} у {n} поставщиков", { sum: t.money(money.overdueTotal), n: money.overdue.length })}
          </span>
        </span>
      ) : money.nextDue?.due ? (
        <span className="mt-2.5 flex items-start gap-2 rounded-xl bg-white/60 px-3 py-2 text-sm font-semibold">
          <CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{t("Оплатить до {date}: {name}", { date: t.day(money.nextDue.due), name: money.nextDue.supplier.displayName })}</span>
        </span>
      ) : null}
    </Link>
  );
}

type Delivery = Awaited<ReturnType<typeof shopDeliveries>>[number];

// «Сегодня»: какие заказы везут сегодня и завтра — сверху главной, до витрины
export async function TodayDeliveries({ orders }: { orders: Delivery[] }) {
  const t = await getT();
  const near = orders.filter((o) => o.when !== "later");
  // В каждой группе не больше трёх — остальное в «Ещё в работе»
  const later = orders.length - (["today", "tomorrow"] as const).reduce((n, k) => n + Math.min(3, near.filter((o) => o.when === k).length), 0);
  if (orders.length === 0) return null;
  const groups = [
    ["today", t("Сегодня привезут")],
    ["tomorrow", t("Завтра привезут")],
  ] as const;
  return (
    <section data-testid="home-today" className="space-y-3">
      {groups.map(([key, title]) => {
        const all = near.filter((o) => o.when === key);
        if (all.length === 0) return null;
        const rows = all.slice(0, 3);
        return (
          <div key={key}>
            <h2 className="mb-2 flex items-center gap-2 font-display text-xl font-bold">
              <Truck className="size-5" aria-hidden />
              {title}
            </h2>
            <ul className="space-y-2">
              {rows.map((o) => (
                <li key={o.id}>
                  <Link href={`/shop/orders/${o.id}`} className="flex items-center gap-3 rounded-[1.25rem] border border-black/10 bg-surface p-3.5">
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold leading-snug [overflow-wrap:anywhere]">{o.supplier.displayName}</span>
                      <span className="block text-sm text-gray-600 tabular-nums">№ {o.number} · {t.money(o.total)}</span>
                      {o.courier && o.status === "IN_TRANSIT" && <span className="block text-sm text-gray-600">{t("Везёт: {name}", { name: o.courier.fullName })}</span>}
                      <StatusChip status={o.status} className="mt-1.5" />
                    </span>
                    <ArrowRight className="size-5 shrink-0 text-gray-400" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {(near.length === 0 || later > 0) && (
        <Link href="/shop/orders" className="flex min-h-12 items-center justify-between gap-3 rounded-[1.25rem] border border-black/10 bg-surface px-4 py-2.5 font-semibold">
          <span>{near.length === 0 ? t("Заказы в работе: {n}", { n: orders.length }) : t("Ещё в работе: {n}", { n: later })}</span>
          <ArrowRight className="size-5 shrink-0 text-gray-400" aria-hidden />
        </Link>
      )}
    </section>
  );
}
