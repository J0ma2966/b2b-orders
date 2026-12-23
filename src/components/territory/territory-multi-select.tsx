"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { sortLocals, type TerritoryOption } from "./types";

// Территория доставки поставщика: целые регионы или отдельные города/районы (ТЗ п. 10).
export function TerritoryMultiSelect({
  territories,
  name = "territoryIds[]",
  defaultValue = [],
}: {
  territories: TerritoryOption[];
  name?: string;
  defaultValue?: string[];
}) {
  const t = useT();
  const [selected, setSelected] = useState(new Set(defaultValue));
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(territories.filter((x) => x.type !== "REGION" && selected.has(x.id)).map((x) => x.parentId!)),
  );
  const regions = territories.filter((x) => x.type === "REGION");
  // Поиск района: показываем только совпавшие регионы и города, их списки раскрыты
  const [q, setQ] = useState("");
  const needle = q.trim().toLocaleLowerCase();
  const hit = (name: string) => !needle || t(name).toLocaleLowerCase().includes(needle) || name.toLocaleLowerCase().includes(needle);

  function toggle(id: string, childIds: string[] = []) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else {
        next.add(id);
        // Регион целиком покрывает города, отдельная отметка не нужна
        childIds.forEach((c) => next.delete(c));
      }
      return next;
    });
  }

  return (
    <div className="space-y-2">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("Найти район или город")}
        aria-label={t("Найти район или город")}
        className="block w-full rounded-xl border-0 bg-surface px-4 py-3 text-base ring-1 ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-brand-500 focus:outline-none"
        data-testid="territory-search"
      />
    <div className="max-h-[28rem] divide-y divide-gray-100 overflow-y-auto rounded-xl ring-1 ring-gray-300">
      {regions.map((r) => {
        const all = sortLocals(territories.filter((x) => x.parentId === r.id), t);
        const regionHit = hit(r.name);
        const children = needle && !regionHit ? all.filter((c) => hit(c.name)) : all;
        if (needle && !regionHit && children.length === 0) return null;
        const regionOn = selected.has(r.id);
        const partial = all.filter((c) => selected.has(c.id)).length;
        const expanded = open.has(r.id) || (!!needle && !regionHit);
        return (
          <div key={r.id} className="px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <input
                type="checkbox"
                className="size-5 shrink-0"
                checked={regionOn}
                onChange={() => toggle(r.id, all.map((c) => c.id))}
                id={`t-${r.id}`}
              />
              <label htmlFor={`t-${r.id}`} className="flex-1 text-[15px] font-medium">
                {t(r.name)} {regionOn && <span className="text-sm font-normal text-gray-500">{t("(весь регион)")}</span>}
                {!regionOn && partial > 0 && <span className="text-sm font-normal text-gray-500">{t("(выбрано: {n})", { n: partial })}</span>}
              </label>
              {all.length > 0 && !regionOn && (
                <button
                  type="button"
                  className="shrink-0 rounded-lg bg-surface px-2.5 py-1.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200"
                  onClick={() =>
                    setOpen((prev) => {
                      const next = new Set(prev);
                      if (next.has(r.id)) next.delete(r.id);
                      else next.add(r.id);
                      return next;
                    })
                  }
                >
                  {expanded ? t("Скрыть") : t("Районы")}
                </button>
              )}
            </div>
            {expanded && !regionOn && (
              <div className="mt-2 grid gap-0.5 pl-7 sm:grid-cols-2">
                {children.map((c) => (
                  <label key={c.id} className="flex min-h-10 items-center gap-2.5 text-[15px]">
                    <input type="checkbox" className="size-5 shrink-0" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                    {t(c.name)}
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {[...selected].map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}
    </div>
    </div>
  );
}
