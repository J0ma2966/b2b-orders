"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { Field } from "@/components/ui";
import { initialFormState } from "@/lib/forms";
import { NumInput } from "@/components/ui/num-input";
import { useT } from "@/lib/i18n/client";
import { updateOrderTermsAction } from "../actions";

export type TermsDefaults = { orderCutoffHour: string; creditOverLimitBlock: boolean; skipAssembly: boolean };

export function OrderTermsForm({ defaults }: { defaults: TermsDefaults }) {
  const t = useT();
  const [state, action, pending] = useActionState(updateOrderTermsAction, initialFormState);
  const v = state.values;
  const fe = state.fieldErrors ?? {};
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Приём заказов до, час" name="orderCutoffHour" error={fe.orderCutoffHour} hint="Например 16: заказ до 16:00 — доставка завтра, позже — послезавтра. Пусто — можно на сегодня">
          <NumInput name="orderCutoffHour" maxLength={2} max={23} defaultValue={v?.orderCutoffHour ?? defaults.orderCutoffHour} />
        </Field>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="creditOverLimitBlock" className="mt-0.5 size-5 shrink-0 accent-brand-600" defaultChecked={v ? v.creditOverLimitBlock === "on" : defaults.creditOverLimitBlock} />
        <span>
          {t("Не принимать заказы сверх кредитного лимита")}
          <span className="mt-0.5 block text-sm text-gray-500">{t("Без галочки заказ оформляется, а вы видите пометку «выше лимита» и сумму, которую нужно получить")}</span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="skipAssembly" className="mt-0.5 size-5 shrink-0 accent-brand-600" defaultChecked={v ? v.skipAssembly === "on" : defaults.skipAssembly} />
        <span>
          {t("Пропускать сборку")}
          <span className="mt-0.5 block text-sm text-gray-500">{t("В принятом заказе сразу доступна кнопка «Готов и назначить доставщика»")}</span>
        </span>
      </label>
      <SubmitButton className="min-h-12 w-full text-[15px]">{t("Сохранить")}</SubmitButton>
    </ActionForm>
  );
}
