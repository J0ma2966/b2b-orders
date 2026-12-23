"use client";

import { useActionState, useState } from "react";
import { Package } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { initialFormState } from "@/lib/forms";
import { formatQty, parseAmount } from "@/lib/catalog";
import { incomeQty } from "@/lib/stock-view";
import { useT } from "@/lib/i18n/client";
import { saveIncomeAction } from "./actions";

export type IncomeRow = {
  id: string;
  name: string;
  unit: string; // базовая единица («шт.»)
  photo: string | null;
  now: string; // остаток сейчас: «12 кор. + 5 шт.»
  box: { unit: string; ratio: number } | null;
  multi: string | null; // у товара несколько своих остатков — подпись единицы
};

export function IncomeForm({ rows }: { rows: IncomeRow[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveIncomeAction, initialFormState);
  const [vals, setVals] = useState<Record<string, number>>({});
  // После сохранения поля очищаются (форма пересоздаётся) — счётчик тоже с нуля
  const [seen, setSeen] = useState(state.at);
  if (state.at !== seen) {
    setSeen(state.at);
    setVals({});
  }
  const filled = Object.values(vals).filter((v) => v > 0).length;
  const set = (id: string, form: HTMLElement) => {
    const box = parseAmount((form.querySelector(`[name="box_${id}"]`) as HTMLInputElement | null)?.value ?? "");
    const qty = parseAmount((form.querySelector(`[name="qty_${id}"]`) as HTMLInputElement | null)?.value ?? "");
    const r = rows.find((x) => x.id === id)!;
    const n = incomeQty(Number.isNaN(box) ? null : box, Number.isNaN(qty) ? null : qty, r.box?.ratio ?? null);
    setVals((v) => ({ ...v, [id]: Number.isNaN(n) ? 0 : n }));
  };
  return (
    // После сохранения форма начинается с чистого листа
    <ActionForm key={state.at ?? "income"} action={action} pending={pending} className="space-y-3" data-testid="income-form">
      <FormMessage state={state} />
      <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl bg-surface ring-1 ring-gray-200/70">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-3 sm:flex-nowrap sm:px-4" data-testid="income-row" data-name={r.name}>
            <input type="hidden" name="unitId" value={r.id} />
            {r.photo ? (
              <img src={r.photo} alt="" className="size-12 shrink-0 rounded-lg bg-white object-contain ring-1 ring-gray-200" />
            ) : (
              <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-400"><Package className="size-5" aria-hidden /></span>
            )}
            <span className="min-w-0 flex-1 basis-40">
              <span className="line-clamp-2 block text-sm font-semibold leading-snug">
                {r.name}
                {r.multi && <span className="font-normal text-gray-500"> · {t(r.multi)}</span>}
              </span>
              <span className="block text-xs text-gray-500">
                {t("Сейчас:")} <b className="text-gray-700">{r.now}</b>
                {r.box && <> · {t("1 {box} = {n} {unit}", { box: t(r.box.unit), n: formatQty(r.box.ratio), unit: t(r.unit) })}</>}
              </span>
            </span>
            <span className="flex w-full items-center gap-2 sm:w-auto" onInput={(e) => set(r.id, e.currentTarget)}>
              {r.box && (
                <label className="flex flex-1 items-center gap-1.5 sm:w-28 sm:flex-none">
                  <Input name={`box_${r.id}`} inputMode="decimal" placeholder="0" className="text-right tabular-nums" aria-label={`${r.name}: ${t(r.box.unit)}`} />
                  <span className="w-8 text-xs text-gray-600">{t(r.box.unit)}</span>
                </label>
              )}
              <label className="flex flex-1 items-center gap-1.5 sm:w-28 sm:flex-none">
                <Input name={`qty_${r.id}`} inputMode="decimal" placeholder="0" className="text-right tabular-nums" aria-label={`${r.name}: ${t(r.unit)}`} />
                <span className="w-8 text-xs text-gray-600">{t(r.unit)}</span>
              </label>
            </span>
            {vals[r.id] > 0 && r.box && (
              <span className="w-full text-right text-xs font-medium text-emerald-700 sm:hidden">+{formatQty(vals[r.id])} {t(r.unit)}</span>
            )}
          </li>
        ))}
      </ul>
      {/* Кнопка всегда под рукой, над нижним меню телефона */}
      <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 rounded-2xl bg-surface/95 p-3 shadow-lg ring-1 ring-gray-200 backdrop-blur md:bottom-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1">
            <Field label="Основание (необязательно)" name="reason">
              <Input name="reason" placeholder={t("Накладная №…")} />
            </Field>
          </div>
          <SubmitButton className="min-h-11 px-6" data-testid="income-save">
            {filled ? t("Сохранить приход ({n})", { n: filled }) : t("Сохранить приход")}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
