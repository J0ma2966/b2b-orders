"use client";

import { useActionState, useMemo, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { Card, cn, Select } from "@/components/ui";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { WEEKDAY_SHORT } from "@/lib/order-core";
import { WEEKDAY_FULL } from "@/lib/delivery-schedule-core";
import { saveScheduleAction } from "../../actions";
import { courierTone } from "../tones";

type Place = { id: string; name: string };
type Deliverer = { id: string; name: string; owner: boolean };
type Row = { territoryId: string; courierId: string | null; weekdays: number[] };

const DAYS = [1, 2, 3, 4, 5, 6, 7];
const WORK_DAYS = [1, 2, 3, 4, 5, 6];
const k = (p: string, c: string | null) => `${p}|${c ?? ""}`;

export function DaysForm({
  cutoffHour,
  territories,
  deliverers,
  assignments,
  unassigned,
}: {
  cutoffHour: number | null;
  territories: Place[];
  deliverers: Deliverer[];
  assignments: Row[];
  unassigned: { territoryId: string; weekdays: number[] }[];
}) {
  const t = useT();
  const [state, action, pending] = useActionState(saveScheduleAction, initialFormState);
  const [days, setDays] = useState(() => {
    const m = new Map<string, number[]>();
    for (const a of assignments) m.set(k(a.territoryId, a.courierId), a.weekdays);
    for (const u of unassigned) m.set(k(u.territoryId, null), u.weekdays);
    return m;
  });
  const [cutoff, setCutoff] = useState(cutoffHour === null ? "" : String(cutoffHour));
  const place = useMemo(() => new Map(territories.map((p) => [p.id, p.name])), [territories]);
  const tone = useMemo(() => new Map(deliverers.map((d, i) => [d.id, courierTone(i)])), [deliverers]);
  const who = useMemo(() => new Map(deliverers.map((d) => [d.id, d.name])), [deliverers]);
  const keys = [...days.keys()];

  // Кто уже везёт в район в этот день (кроме этого доставщика)
  const takenBy = (p: string, c: string | null, d: number) => {
    if (c === null) return null;
    for (const key of keys) {
      const [kp, kc] = key.split("|");
      if (kp === p && kc && kc !== c && days.get(key)!.includes(d)) return kc;
    }
    return null;
  };
  const set = (p: string, c: string | null, list: number[]) =>
    setDays((prev) => {
      const next = new Map(prev);
      // Дни, которые сейчас у других доставщиков района, не отбираются
      next.set(k(p, c), [...new Set(list)].filter((d) => !takenBy(p, c, d)).sort());
      return next;
    });
  const toggle = (p: string, c: string | null, d: number) => {
    const cur = days.get(k(p, c)) ?? [];
    set(p, c, cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]);
  };

  const rows: Row[] = keys.map((key) => {
    const [p, c] = key.split("|");
    return { territoryId: p, courierId: c || null, weekdays: days.get(key)! };
  });

  // Итог по дням недели: какие районы и кто везёт
  const week = DAYS.map((d) => ({
    d,
    items: rows.filter((r) => r.weekdays.includes(d)).map((r) => ({ name: place.get(r.territoryId) ?? "", courierId: r.courierId })),
  }));
  const everyDay = territories.filter((p) => rows.filter((r) => r.territoryId === p.id).every((r) => r.weekdays.length === 0));

  const dayRow = (p: string, c: string | null) => {
    const cur = days.get(k(p, c)) ?? [];
    return (
      <div className="space-y-2">
      <div className="grid grid-cols-7 gap-1 sm:flex sm:gap-1.5">
        {DAYS.map((d) => {
          const other = takenBy(p, c, d);
          const on = cur.includes(d);
          return (
            <button
              key={d}
              type="button"
              disabled={!!other}
              aria-pressed={on}
              title={other ? t("Этот день у: {name}", { name: who.get(other) ?? "" }) : t(WEEKDAY_FULL[d - 1])}
              onClick={() => toggle(p, c, d)}
              className={cn(
                "grid h-11 place-items-center rounded-xl text-sm font-semibold ring-1 transition-colors sm:w-11",
                on ? "bg-brand-600 text-on-brand ring-brand-600" : other ? "cursor-not-allowed bg-gray-50 text-gray-300 line-through ring-gray-100" : "bg-surface text-gray-700 ring-gray-200 hover:ring-brand-500",
              )}
            >
              {t(WEEKDAY_SHORT[d - 1])}
            </button>
          );
        })}
      </div>
        <span className="flex w-full gap-2">
          <button type="button" onClick={() => set(p, c, WORK_DAYS)} className="min-h-10 flex-1 rounded-xl bg-brand-50 px-3 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 sm:flex-none">{t("Пн–Сб")}</button>
          <button type="button" onClick={() => set(p, c, [])} className="min-h-10 flex-1 rounded-xl bg-surface px-3 text-sm font-semibold text-gray-700 ring-1 ring-gray-300 sm:flex-none">{t("Сбросить")}</button>
        </span>
      </div>
    );
  };

  const placeRow = (p: string, c: string | null) => {
    const others = c ? rows.filter((r) => r.territoryId === p && r.courierId && r.courierId !== c && r.weekdays.length > 0) : [];
    const cur = days.get(k(p, c)) ?? [];
    return (
      <li key={k(p, c)} className="space-y-2 py-3" data-place={p} data-courier={c ?? ""}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-medium">{place.get(p)}</span>
          {cur.length === 0 && <span className="text-sm text-amber-700">{others.length ? t("дни не отмечены") : t("дни не отмечены — доставка каждый день")}</span>}
        </div>
        {dayRow(p, c)}
        {others.length > 0 && (
          <p className="text-sm text-gray-500">
            {others.map((o) => `${who.get(o.courierId!)}: ${o.weekdays.map((d) => t(WEEKDAY_SHORT[d - 1])).join(", ")}`).join(" · ")}
          </p>
        )}
      </li>
    );
  };

  const byCourier = deliverers.map((d) => ({ d, places: territories.filter((p) => days.has(k(p.id, d.id))) })).filter((x) => x.places.length > 0);
  const free = territories.filter((p) => days.has(k(p.id, null)));

  return (
    <ActionForm action={action} pending={pending} className="grid max-w-6xl gap-4 lg:grid-cols-5">
      <input type="hidden" name="schedule" value={JSON.stringify(rows)} />
      <div className="space-y-4 lg:col-span-3">
        <FormMessage state={state} />
        <Card>
          <h2 className="text-base font-semibold">{t("Приём заказов")}</h2>
          <p className="mt-1 mb-3 text-sm text-gray-500">{t("Заказ до этого часа — доставка в ближайший ваш день начиная с завтра, позже — через день.")}</p>
          <Select name="orderCutoffHour" value={cutoff} onChange={(e) => setCutoff(e.target.value)} className="max-w-xs">
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <option key={h} value={h}>{t("до {h}:00", { h })}</option>
            ))}
            <option value="">{t("Без ограничения (можно на сегодня)")}</option>
          </Select>
        </Card>
        {byCourier.map(({ d, places }) => (
          <Card key={d.id}>
            <div className="mb-1 flex items-center gap-2">
              <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", tone.get(d.id))}>{d.owner ? t("{name} (вы)", { name: d.name }) : d.name}</span>
              <span className="text-sm text-gray-500">{t("районов: {n}", { n: places.length })}</span>
            </div>
            <ul className="divide-y divide-gray-100">{places.map((p) => placeRow(p.id, d.id))}</ul>
          </Card>
        ))}
        {free.length > 0 && (
          <Card>
            <h2 className="text-base font-semibold">{t("Районы без доставщика")}</h2>
            <p className="text-sm text-gray-500">{t("Магазины увидят эти дни. Доставщика можно закрепить на шаге 2.")}</p>
            <ul className="divide-y divide-gray-100">{free.map((p) => placeRow(p.id, null))}</ul>
          </Card>
        )}
        <SubmitButton className="min-h-12 w-full text-[15px]" pendingText="Сохраняем…">{t("Сохранить расписание")}</SubmitButton>
      </div>
      <div className="lg:col-span-2">
        <Card className="lg:sticky lg:top-4">
          <h2 className="mb-1 text-base font-semibold">{t("Так увидят магазины и доставщики")}</h2>
          {everyDay.length > 0 && (
            <p className="my-2 rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-600">
              <b>{t("Каждый день")}:</b> {everyDay.map((p) => p.name).join(", ")}
            </p>
          )}
          <ul className="divide-y divide-gray-100">
            {week.map(({ d, items }) => (
              <li key={d} className="flex gap-3 py-2">
                <span className="w-24 shrink-0 text-sm font-semibold">{t(WEEKDAY_FULL[d - 1])}</span>
                <span className="flex flex-1 flex-wrap gap-1">
                  {items.length === 0 ? (
                    <span className="text-sm text-gray-400">{t("нет выездов")}</span>
                  ) : (
                    items.map((it, i) => (
                      <span key={i} className={cn("rounded-full px-2 py-0.5 text-xs font-medium", it.courierId ? tone.get(it.courierId) : "bg-gray-100 text-gray-700")}>
                        {it.name}
                        {it.courierId && <span className="opacity-70"> · {who.get(it.courierId)?.split(" ")[0]}</span>}
                      </span>
                    ))
                  )}
                </span>
              </li>
            ))}
          </ul>
          {cutoff !== "" && <p className="mt-3 text-sm text-gray-500">{t("Заказы принимаются до {h}:00 — доставка со следующего дня", { h: cutoff })}</p>}
        </Card>
      </div>
    </ActionForm>
  );
}
