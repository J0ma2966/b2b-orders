"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, cn } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { initialFormState } from "@/lib/forms";
import { DEBT_OWNER, type DebtOwner } from "@/lib/dealer-core";
import { useT } from "@/lib/i18n/client";
import { addDealerAction, saveDebtOwnerAction, updateDealerAction } from "./actions";

// «Чей долг магазина?» — два больших варианта, выбранный отмечен, одна кнопка
export function DebtOwnerForm({ value }: { value: DebtOwner | null }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveDebtOwnerAction, initialFormState);
  const [pick, setPick] = useState<DebtOwner | "">(value ?? "");
  return (
    <ActionForm action={action} pending={pending} className="space-y-3" data-testid="debt-owner">
      <FormMessage state={state} />
      <div className="grid gap-2 sm:grid-cols-2">
        {(["FACTORY", "DEALER"] as const).map((k) => (
          <label
            key={k}
            className={cn(
              "flex cursor-pointer gap-3 rounded-2xl p-4 ring-2 transition-colors",
              pick === k ? "bg-emerald-50 ring-emerald-500" : "bg-surface ring-gray-200 hover:ring-gray-300",
            )}
            data-owner={k}
          >
            <input type="radio" name="dealerDebt" value={k} checked={pick === k} onChange={() => setPick(k)} className="mt-1 size-4 shrink-0" />
            <span>
              <span className="flex flex-wrap items-center gap-2 font-semibold">
                {t(DEBT_OWNER[k].label)}
                {value === k && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">{t("сейчас")}</span>}
              </span>
              <span className="mt-1 block text-sm text-gray-600">{t(DEBT_OWNER[k].hint)}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="secondary" data-testid="debt-owner-save" disabled={!pick || pick === value}>{t("Сохранить выбор")}</SubmitButton>
        <span className="text-xs text-gray-500">{t("Можно поменять в любой момент: меняется только расчёт «Должен» у дилеров.")}</span>
      </div>
    </ActionForm>
  );
}

export function AddDealerForm({ candidates }: { candidates: { userId: string; name: string; phone: string }[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(addDealerAction, initialFormState);
  return (
    <ActionForm key={state.at ?? "add"} action={action} pending={pending} className="space-y-3" data-testid="add-dealer">
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        <Field label="Доставщик" name="userId">
          <Select name="userId" required defaultValue="">
            <option value="" disabled>{t("Выберите")}</option>
            {candidates.map((c) => (
              <option key={c.userId} value={c.userId}>{c.name} · {c.phone}</option>
            ))}
          </Select>
        </Field>
        <Field label="Наценка, %" name="markup" error={state.fieldErrors?.markup}>
          <Input name="markup" inputMode="decimal" placeholder="10" />
        </Field>
        <SubmitButton data-testid="add-dealer-save">{t("Сделать дилером")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function MarkupForm({ dealerId, markup }: { dealerId: string; markup: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(updateDealerAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-2" data-testid="markup-form">
      <FormMessage state={state} />
      <input type="hidden" name="dealerId" value={dealerId} />
      <div className="flex items-end gap-2">
        <div className="w-32">
          <Field label="Наценка, %" name="markup" error={state.fieldErrors?.markup}>
            <Input name="markup" inputMode="decimal" defaultValue={String(markup)} />
          </Field>
        </div>
        <SubmitButton variant="secondary">{t("Сохранить")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
