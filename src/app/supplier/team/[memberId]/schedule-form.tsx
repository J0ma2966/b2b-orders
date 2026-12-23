"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { cn } from "@/components/ui";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { WEEKDAY_SHORT } from "@/lib/order-core";
import { WEEKDAY_FULL } from "@/lib/delivery-schedule-core";
import { saveCourierScheduleAction } from "../../actions";

type Place = { id: string; name: string; label: string };
const DAYS = [1, 2, 3, 4, 5, 6, 7];

// Районы доставщика и его дни: отметил район — выбирает дни; день района, занятый другим доставщиком, недоступен
export function CourierScheduleForm({
  courierId,
  places,
  mine,
  others,
}: {
  courierId: string;
  places: Place[];
  mine: { territoryId: string; weekdays: number[] }[];
  others: { territoryId: string; name: string; weekdays: number[] }[];
}) {
  const t = useT();
  const [state, action, pending] = useActionState(
    saveCourierScheduleAction,
    initialFormState,
  );
  const [sel, setSel] = useState(
    () => new Map(mine.map((m) => [m.territoryId, m.weekdays])),
  );
  // Свои районы — первыми
  const [order] = useState(() =>
    [...places].sort((a, b) => Number(sel.has(b.id)) - Number(sel.has(a.id))),
  );
  const takenBy = (p: string, d: number) =>
    others.find((o) => o.territoryId === p && o.weekdays.includes(d))?.name ??
    null;
  const update = (p: string, days: number[] | null) =>
    setSel((prev) => {
      const next = new Map(prev);
      if (days === null) next.delete(p);
      else next.set(p, [...new Set(days)].filter((d) => !takenBy(p, d)).sort());
      return next;
    });
  const value = JSON.stringify(
    [...sel.entries()].map(([territoryId, weekdays]) => ({
      territoryId,
      weekdays,
    })),
  );
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <input type="hidden" name="courierId" value={courierId} />
      <input type="hidden" name="places" value={value} />
      <FormMessage state={state} />
      <p className="text-sm text-gray-500">
        {t(
          "Отметьте районы, куда ездит этот доставщик, и дни выезда. День района, который уже у другого доставщика, выбрать нельзя.",
        )}
      </p>
      <ul className="divide-y divide-gray-100 rounded-2xl ring-1 ring-gray-200">
        {order.map((p) => {
          const on = sel.has(p.id);
          const days = sel.get(p.id) ?? [];
          const rest = others.filter(
            (o) => o.territoryId === p.id && o.weekdays.length > 0,
          );
          return (
            <li
              key={p.id}
              data-place={p.id}
              className={cn("space-y-2 px-3 py-3", on && "bg-brand-50/40")}
            >
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => update(p.id, e.target.checked ? [] : null)}
                  className="size-5"
                />
                <span className="min-w-0">
                  <span className="block font-medium">{p.name}</span>
                  {p.label !== p.name && (
                    <span className="block text-sm text-gray-500">
                      {p.label}
                    </span>
                  )}
                </span>
              </label>
              {on && (
                <div className="space-y-2">
                  <div className="grid grid-cols-7 gap-1">
                    {DAYS.map((d) => {
                      const other = takenBy(p.id, d);
                      const active = days.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          disabled={!!other}
                          aria-pressed={active}
                          title={
                            other
                              ? t("Этот день у: {name}", { name: other })
                              : t(WEEKDAY_FULL[d - 1])
                          }
                          onClick={() =>
                            update(
                              p.id,
                              active
                                ? days.filter((x) => x !== d)
                                : [...days, d],
                            )
                          }
                          className={cn(
                            "grid h-11 place-items-center rounded-xl text-sm font-semibold ring-1",
                            active
                              ? "bg-brand-600 text-on-brand ring-brand-600"
                              : other
                                ? "cursor-not-allowed bg-gray-50 text-gray-300 line-through ring-gray-100"
                                : "bg-surface text-gray-700 ring-gray-300 hover:ring-brand-500",
                          )}
                        >
                          {t(WEEKDAY_SHORT[d - 1])}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => update(p.id, [1, 2, 3, 4, 5, 6])}
                      className="min-h-10 rounded-xl bg-brand-50 px-3 text-sm font-semibold text-brand-700 ring-1 ring-brand-200"
                    >
                      {t("Пн–Сб")}
                    </button>
                    {days.length === 0 && (
                      <span className="text-sm text-amber-700">
                        {t("дни не отмечены")}
                      </span>
                    )}
                  </div>
                </div>
              )}
              {rest.length > 0 && (
                <p className="pl-7 text-sm text-gray-500">
                  {rest
                    .map(
                      (o) =>
                        `${o.name}: ${o.weekdays.map((d) => t(WEEKDAY_SHORT[d - 1])).join(", ")}`,
                    )
                    .join(" · ")}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <SubmitButton>{t("Сохранить")}</SubmitButton>
    </ActionForm>
  );
}
