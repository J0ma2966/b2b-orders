import Link from "next/link";
import { cn, EmptyState } from "@/components/ui";
import { requireDeliverer } from "@/lib/auth/current";
import { courierWeek } from "@/lib/delivery-schedule";
import { WEEKDAY_FULL } from "@/lib/delivery-schedule-core";
import { getT } from "@/lib/i18n/server";
import { isoWeekday, tashkentDay } from "@/lib/order-core";
import { shortDate } from "@/lib/delivery-days";

// «Моё расписание»: в какие дни недели и в какие районы доставщик выезжает (задаёт поставщик
// на странице «Районы и дни доставки»). Неделя начинается с сегодняшнего дня.
export default async function CourierSchedulePage() {
  const t = await getT();
  const ctx = await requireDeliverer();
  const week = await courierWeek(ctx.supplier.id, ctx.auth.user.id, t);
  const now = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = tashkentDay(now, i);
    const wd = isoWeekday(date);
    return { i, date, wd, places: week.days[wd - 1].places };
  });
  const any = week.days.some((d) => d.places.length > 0) || week.unscheduled.length > 0;
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">{t("Моё расписание")}</h1>
      <p className="mb-4 text-sm text-gray-500">{ctx.supplier.displayName}</p>
      {!any ? (
        <EmptyState>{t("Поставщик ещё не закрепил за вами районы.")}</EmptyState>
      ) : (
        <ol className="space-y-2">
          {days.map(({ i, date, wd, places }) => (
            <li key={i} className={cn("rounded-2xl p-4 ring-1", i === 0 ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface ring-gray-200")}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-lg font-bold">{i === 0 ? t("Сегодня") : i === 1 ? t("Завтра") : t(WEEKDAY_FULL[wd - 1])}</span>
                <span className={cn("text-sm", i === 0 ? "opacity-80" : "text-gray-500")}>{shortDate(t, date)}</span>
              </div>
              {places.length === 0 ? (
                <p className={cn("mt-1 text-sm", i === 0 ? "opacity-80" : "text-gray-500")}>{t("Выездов нет")}</p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {places.map((p) => (
                    <li key={p.territoryId} className={cn("rounded-full px-3 py-1 text-sm font-semibold", i === 0 ? "bg-black/15" : "bg-gray-100")} title={p.label}>
                      {p.name}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      {week.unscheduled.length > 0 && (
        <section className="mt-5 rounded-2xl bg-surface p-4 ring-1 ring-gray-200">
          <h2 className="text-sm font-semibold">{t("Районы без отмеченных дней")}</h2>
          <p className="mt-1 text-sm text-gray-500">{week.unscheduled.map((p) => p.name).join(", ")}</p>
        </section>
      )}
      <Link href="/courier" className="mt-5 flex min-h-12 items-center justify-center rounded-2xl bg-gray-100 text-sm font-semibold text-ink hover:bg-gray-200">
        {t("Мои доставки")}
      </Link>
    </>
  );
}
