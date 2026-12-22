"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { cn } from "@/components/ui";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { saveCourierSplitAction } from "../../actions";
import { courierTone } from "../tones";

type Place = { id: string; name: string; label: string };
type Deliverer = { id: string; name: string; owner: boolean };

export function SplitForm({ territories, deliverers, selected }: { territories: Place[]; deliverers: Deliverer[]; selected: [string, string][] }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveCourierSplitAction, initialFormState);
  const [on, setOn] = useState(() => new Set(selected.map(([p, c]) => `${p}|${c}`)));
  const toggle = (p: string, c: string) =>
    setOn((prev) => {
      const next = new Set(prev);
      const k = `${p}|${c}`;
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  // «Все районы — ему»: доставщик получает все районы, остальные с них снимаются
  const allTo = (c: string) => setOn(new Set(territories.map((p) => `${p.id}|${c}`)));
  const count = (c: string) => territories.filter((p) => on.has(`${p.id}|${c}`)).length;
  const empty = territories.filter((p) => !deliverers.some((d) => on.has(`${p.id}|${d.id}`))).length;
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <FormMessage state={state} />
      <p className="text-sm text-gray-500">
        {t("Нажмите на доставщика в строке района. В одном районе можно отметить нескольких — на следующем шаге каждому дадите свои дни.")}
      </p>
      <div className="flex flex-wrap gap-2">
        {deliverers.map((d, i) => (
          <div key={d.id} className={cn("flex items-center gap-2 rounded-2xl py-1.5 pr-1.5 pl-3 text-sm", courierTone(i))}>
            <span className="font-semibold">{d.owner ? t("{name} (вы)", { name: d.name }) : d.name}</span>
            <span className="tabular-nums opacity-70">{t("районов: {n}", { n: count(d.id) })}</span>
            <button type="button" onClick={() => allTo(d.id)} className="rounded-xl bg-white/70 px-2.5 py-1 text-xs font-semibold hover:bg-white">
              {t("Все районы")}
            </button>
          </div>
        ))}
      </div>
      <ul className="divide-y divide-gray-100 rounded-2xl ring-1 ring-gray-200">
        {territories.map((p) => {
          const none = !deliverers.some((d) => on.has(`${p.id}|${d.id}`));
          return (
            <li key={p.id} data-place={p.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="min-w-0 sm:w-56 sm:shrink-0">
                <div className="truncate font-medium">{p.name}</div>
                {p.label !== p.name && <div className="truncate text-xs text-gray-500">{p.label}</div>}
              </div>
              <div className="flex flex-1 flex-wrap gap-1.5">
                {deliverers.map((d, i) => {
                  const checked = on.has(`${p.id}|${d.id}`);
                  return (
                    <label
                      key={d.id}
                      className={cn(
                        "flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-medium ring-1 select-none",
                        checked ? cn(courierTone(i), "ring-transparent") : "bg-surface text-gray-600 ring-gray-200 hover:ring-gray-400",
                      )}
                    >
                      <input type="checkbox" name={`split_${p.id}`} value={d.id} checked={checked} onChange={() => toggle(p.id, d.id)} className="size-4" />
                      {d.name}
                    </label>
                  );
                })}
                {none && <span className="self-center text-xs text-amber-700">{t("никто не закреплён")}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      {empty > 0 && <p className="text-sm text-amber-700">{t("Районов без доставщика: {n}. Дни для них можно отметить на следующем шаге.", { n: empty })}</p>}
      <div className="grid gap-2 sm:flex">
        <SubmitButton name="next" value="1" className="min-h-12 w-full text-[15px] sm:w-auto" pendingText="Сохраняем…">{t("Сохранить и дальше →")}</SubmitButton>
        <SubmitButton variant="secondary" className="min-h-12 w-full text-[15px] sm:w-auto" pendingText="Сохраняем…">{t("Сохранить")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
