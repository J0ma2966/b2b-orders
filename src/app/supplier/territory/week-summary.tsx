import { cn } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { WEEKDAY_FULL } from "@/lib/delivery-schedule-core";
import { isoWeekday, tashkentDay } from "@/lib/order-core";
import type { ScheduleView } from "@/lib/delivery-schedule";
import { courierTone } from "./tones";

// Неделя поставщика: в какой день какие районы и кто везёт. Районы «каждый день» — отдельной строкой.
export async function WeekSummary({ view }: { view: ScheduleView }) {
  const t = await getT();
  const today = isoWeekday(tashkentDay(new Date(), 0));
  const names = new Map(view.deliverers.map((d, i) => [d.id, { name: d.name, i }]));
  const byTerritory = new Map(view.territories.map((x) => [x.territoryId, x]));
  const everyDay = view.territories.filter((x) => x.weekdays.length === 0);
  return (
    <div className="space-y-2">
      {everyDay.length > 0 && (
        <p className="rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-600">
          <b>{t("Каждый день")}:</b> {everyDay.map((x) => x.name).join(", ")}
        </p>
      )}
      <ul className="divide-y divide-gray-100">
        {[1, 2, 3, 4, 5, 6, 7].map((d) => {
          const places = view.territories.filter((x) => x.weekdays.includes(d));
          return (
            <li key={d} className={cn("flex gap-3 py-2.5", d === today && "-mx-2 rounded-xl bg-brand-50 px-2")}>
              <span className="w-28 shrink-0 text-sm font-semibold">
                {t(WEEKDAY_FULL[d - 1])}
                {d === today && <span className="block text-xs font-normal text-brand-700">{t("сегодня")}</span>}
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {places.length === 0 ? (
                  <span className="text-sm text-gray-400">{t("нет выездов")}</span>
                ) : (
                  places.map((p) => {
                    const who = view.assignments.find((a) => a.territoryId === p.territoryId && a.weekdays.includes(d));
                    const c = who ? names.get(who.courierId) : undefined;
                    return (
                      <span key={p.territoryId} className={cn("rounded-full px-2.5 py-1 text-xs font-medium", c ? courierTone(c.i) : "bg-gray-100 text-gray-700")}>
                        {byTerritory.get(p.territoryId)?.name}
                        {c && <span className="opacity-70"> · {c.name.split(" ")[0]}</span>}
                      </span>
                    );
                  })
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
