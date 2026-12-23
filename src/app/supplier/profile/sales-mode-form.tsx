"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { SalesModeField } from "@/components/supplier/sales-mode-field";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { updateSalesModeAction } from "../actions";

export function SalesModeForm({ defaultValue }: { defaultValue: string | null }) {
  const t = useT();
  const [state, action, pending] = useActionState(updateSalesModeAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <FormMessage state={state} />
      <SalesModeField defaultValue={defaultValue} error={state.fieldErrors?.salesMode} />
      <SubmitButton className="min-h-12 w-full text-[15px]">{t("Сохранить")}</SubmitButton>
    </ActionForm>
  );
}
