import Link from "next/link";
import { ArrowRight, Clock, Truck, Wallet } from "lucide-react";
import { Alert, EmptyState, cn } from "@/components/ui";
import { Avatar, tileColor } from "@/components/shop/ui";
import { SupportLink } from "@/components/support-link";
import { db } from "@/lib/db";
import { requireShop } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { availableSuppliersForShop } from "@/lib/territory";
import { supplierTermsForShop } from "@/lib/supplier-terms";
import { fileUrl } from "@/lib/storage-url";
import { isoWeekday, sameDay, tashkentDay, WEEKDAY_SHORT } from "@/lib/order-core";
import { WEEKDAY_FULL } from "@/lib/delivery-schedule-core";
import { dayWithDate, daysLabel, shortDate } from "@/lib/delivery-days";

// «Дни доставки»: какие поставщики в какой день приезжают в район магазина. Сверху — ближайшие
// 7 дней (на какие ещё можно заказать), ниже — каждый поставщик со своими днями и ближайшей датой.
export default async function ShopDeliveryDaysPage() {
  const [ctx, t] = await Promise.all([requireShop(), getT()]);
  const shop = ctx.shop;
  if (shop.isBlocked)
    return (
      <Alert tone="error">
        {t("Магазин заблокирован администратором платформы. Заказы недоступны.")}{" "}
        <SupportLink topic="blocked" className="underline">{t("Написать в поддержку")}</SupportLink>
      </Alert>
    );
  const [suppliers, territory] = await Promise.all([
    availableSuppliersForShop(shop.territoryId),
    db.territory.findUnique({ where: { id: shop.territoryId }, select: { name: true } }),
  ]);
  const now = new Date();
  const rows = await Promise.all(
    suppliers.map(async (s) => {
      const terms = await supplierTermsForShop(db, s.id, shop.territoryId);
      return { s, terms, dates: terms.dates(now) };
    }),
  );
  const week = Array.from({ length: 7 }, (_, i) => tashkentDay(now, i));
  const todayWd = isoWeekday(week[0]);

  return (
    <div className="space-y-6">
      <header className="pt-1">
        <h1 className="font-display text-[2rem] leading-none font-bold tracking-tight">{t("Дни доставки")}</h1>
        <p className="mt-2 text-sm text-gray-500">
          {territory ? t("Когда поставщики приезжают в ваш район: {place}", { place: t(territory.name) }) : t("Когда поставщики приезжают в ваш район")}
        </p>
      </header>

      {rows.length === 0 ? (
        <EmptyState>{t("Пока ни один поставщик не доставляет в ваш район.")}</EmptyState>
      ) : (
        <>
          <section>
            <h2 className="mb-3 font-display text-xl font-bold">{t("Ближайшие 7 дней")}</h2>
            <ol className="space-y-2">
              {week.map((day, i) => {
                const wd = isoWeekday(day);
                const coming = rows.filter((r) => r.terms.weekdays.length === 0 || r.terms.weekdays.includes(wd));
                return (
                  <li key={i} className={cn("rounded-[1.5rem] p-3.5", i === 0 ? "bg-night text-white" : "bg-surface")}>
                    <div className="mb-2 flex items-baseline justify-between gap-3">
                      <span className="font-display text-lg font-bold">
                        {i === 0 ? t("Сегодня") : i === 1 ? t("Завтра") : t(WEEKDAY_FULL[wd - 1])}
                      </span>
                      <span className={cn("text-sm", i === 0 ? "text-white/60" : "text-gray-500")}>
                        {t(WEEKDAY_SHORT[wd - 1])}, {shortDate(t, day)}
                      </span>
                    </div>
                    {coming.length === 0 ? (
                      <p className={cn("text-sm", i === 0 ? "text-white/60" : "text-gray-400")}>{t("Доставок нет")}</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {coming.map(({ s, dates }) => {
                          // Заказ на этот день ещё можно оформить?
                          const canOrder = dates.some((d) => sameDay(d, day));
                          return (
                            <Link
                              key={s.id}
                              href={`/shop/suppliers/${s.id}`}
                              className={cn(
                                "flex min-h-9 items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-semibold",
                                canOrder ? (i === 0 ? "bg-lime text-night" : tileColor(s.displayName) + " text-night") : i === 0 ? "bg-white/10 text-white/70" : "bg-page text-gray-500",
                              )}
                              title={canOrder ? t("Можно заказать на этот день") : t("Заказ на этот день уже закрыт")}
                            >
                              <Avatar name={s.displayName} src={fileUrl(s.logoPath)} className="size-7 text-[0.65rem]" />
                              <span className="max-w-[11rem] truncate">{s.displayName}</span>
                              {!canOrder && <Clock className="size-3.5 opacity-70" aria-label={t("Заказ на этот день уже закрыт")} />}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
              <Clock className="size-3.5" aria-hidden />
              {t("— заказ на этот день уже закрыт, ближайшую дату смотрите ниже")}
            </p>
          </section>

          <section>
            <h2 className="mb-3 font-display text-xl font-bold">{t("Поставщики")}</h2>
            <ul className="space-y-3">
              {rows.map(({ s, terms, dates }) => {
                const next = dates[0] ?? null;
                return (
                  <li key={s.id}>
                    <Link href={`/shop/suppliers/${s.id}`} className="block rounded-[1.5rem] bg-surface p-4">
                      <span className="flex items-center gap-3">
                        <Avatar name={s.displayName} src={fileUrl(s.logoPath)} className="size-12 text-base" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-display text-lg leading-tight font-bold">{s.displayName}</span>
                          <span className="block truncate text-sm text-gray-500">{daysLabel(t, terms.weekdays)}</span>
                        </span>
                        <ArrowRight className="size-5 shrink-0 text-gray-400" aria-hidden />
                      </span>
                      <span className="mt-3 grid grid-cols-7 gap-1" aria-label={daysLabel(t, terms.weekdays)}>
                        {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                          const on = terms.weekdays.length === 0 || terms.weekdays.includes(d);
                          return (
                            <span
                              key={d}
                              className={cn(
                                "grid h-9 place-items-center rounded-xl text-xs font-bold",
                                on ? "bg-lime text-night" : "bg-page text-gray-400",
                                d === todayWd && "ring-2 ring-night",
                              )}
                            >
                              {t(WEEKDAY_SHORT[d - 1])}
                            </span>
                          );
                        })}
                      </span>
                      <span className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        <span className="flex items-center gap-1.5 text-gray-600" data-testid="delivery-days-min">
                          <Wallet className="size-4" aria-hidden />
                          {terms.minOrderTotal !== null ? t("Мин. заказ {sum}", { sum: t.money(terms.minOrderTotal) }) : t("Без минимума")}
                        </span>
                        {terms.cutoffHour !== null && (
                          <span className="flex items-center gap-1.5 text-gray-600">
                            <Clock className="size-4" aria-hidden />
                            {t("Заказ до {h}:00", { h: terms.cutoffHour })}
                          </span>
                        )}
                        {next ? (
                          <span className="flex items-center gap-1.5 font-semibold">
                            <Truck className="size-4" aria-hidden />
                            {t("Ближайшая доставка: {date}", { date: dayWithDate(t, next) })}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1.5 font-semibold">
                            <Truck className="size-4" aria-hidden />
                            {t("Можно заказать на сегодня")}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
