"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { actionLink, cn, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { initialFormState } from "@/lib/forms";
import { createBonusAction } from "./actions";
import { useT } from "@/lib/i18n/client";

// «до» одной кнопкой: через неделю, две, месяц
function plusDays(from: string, n: number) {
  const d = new Date(`${from}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function BonusForm({ units, today }: { units: { id: string; label: string }[]; today: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(createBonusAction, initialFormState);
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  const [starts, setStarts] = useState(v.startsAt ?? today);
  const [ends, setEnds] = useState(v.endsAt ?? plusDays(today, 30));
  const [repeat, setRepeat] = useState(v.repeatable ? v.repeatable === "on" : true);
  const unitOptions = (
    <>
      <option value="">{t("— выберите —")}</option>
      {units.map((u) => (
        <option key={u.id} value={u.id}>{u.label}</option>
      ))}
    </>
  );
  if (state.ok)
    return (
      <div className="space-y-3">
        <FormMessage state={state} />
        <Link href="/supplier/bonuses" className={cn(actionLink, "w-full justify-center")}>{t("К списку акций")}</Link>
      </div>
    );
  return (
    <ActionForm key={state.at ?? "b"} action={action} pending={pending} className="space-y-4">
      <FormMessage state={state} />
      <Field label="Название акции" name="name" error={fe.name} hint="Его увидят магазины">
        <Input name="name" defaultValue={v.name} placeholder={t("10 + 1 на воду")} />
      </Field>
      <fieldset className="space-y-3 rounded-2xl bg-gray-50 p-3.5 ring-1 ring-gray-200">
        <legend className="sr-only">{t("Что купить")}</legend>
        <div className="text-[15px] font-bold">{t("1. Что должен купить магазин")}</div>
        <Field label="Товар" name="triggerUnitId" error={fe.triggerUnitId}>
          <Select name="triggerUnitId" defaultValue={v.triggerUnitId ?? ""}>{unitOptions}</Select>
        </Field>
        <Field label="Сколько" name="triggerQty" error={fe.triggerQty}>
          <Input name="triggerQty" inputMode="decimal" defaultValue={v.triggerQty ?? "10"} />
        </Field>
      </fieldset>
      <fieldset className="space-y-3 rounded-2xl bg-emerald-50 p-3.5 ring-1 ring-emerald-200">
        <legend className="sr-only">{t("Подарок")}</legend>
        <div className="text-[15px] font-bold">{t("2. Что получит в подарок")}</div>
        <Field label="Товар" name="giftUnitId" error={fe.giftUnitId}>
          <Select name="giftUnitId" defaultValue={v.giftUnitId ?? ""}>{unitOptions}</Select>
        </Field>
        <Field label="Сколько в подарок" name="giftQty" error={fe.giftQty}>
          <Input name="giftQty" inputMode="decimal" defaultValue={v.giftQty ?? "1"} />
        </Field>
      </fieldset>
      <div className="space-y-2">
        <div className="text-[15px] font-bold">{t("3. Сколько раз дарить")}</div>
        {repeat && <input type="hidden" name="repeatable" value="on" />}
        <div className="grid gap-2" role="radiogroup">
          {[
            [true, "За каждые 10 — подарок", "Купил 20 — получит 2 подарка"],
            [false, "Один подарок на заказ", "Сколько бы ни купил — 1 подарок"],
          ].map(([val, title, sub]) => (
            <button
              key={String(val)}
              type="button"
              role="radio"
              aria-checked={repeat === val}
              onClick={() => setRepeat(val as boolean)}
              className={cn("rounded-xl px-3.5 py-2.5 text-left ring-1", repeat === val ? "bg-brand-50 ring-2 ring-brand-500" : "bg-surface ring-gray-300")}
              data-testid={val ? "bonus-repeat" : "bonus-once"}
            >
              <span className="block font-semibold">{t(title as string)}</span>
              <span className="block text-sm text-gray-600">{t(sub as string)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <div className="text-[15px] font-bold">{t("4. Сроки")}</div>
        <Field label="Начало" name="startsAt" error={fe.startsAt}>
          <Input name="startsAt" type="date" value={starts} onChange={(e) => setStarts(e.target.value)} />
        </Field>
        <Field label="Конец" name="endsAt" error={fe.endsAt}>
          <Input name="endsAt" type="date" value={ends} onChange={(e) => setEnds(e.target.value)} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          {[
            [7, "Неделя"],
            [14, "2 недели"],
            [30, "Месяц"],
          ].map(([n, label]) => {
            const val = plusDays(starts || today, n as number);
            return (
              <button key={n} type="button" onClick={() => setEnds(val)} className={cn("min-h-11 rounded-xl text-sm font-semibold ring-1", ends === val ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface ring-gray-300")}>
                {t(label as string)}
              </button>
            );
          })}
        </div>
      </div>
      <SubmitButton className="min-h-12 w-full text-[15px]" pendingText="Сохраняем…">{t("Создать акцию")}</SubmitButton>
    </ActionForm>
  );
}
