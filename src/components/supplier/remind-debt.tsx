"use client";

import { useActionState } from "react";
import { BellRing } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { remindDebtAction } from "@/app/supplier/shops/actions";

// «Напомнить о долге» в карточке магазина: уведомление владельцу магазина, не чаще раза в сутки
export function RemindDebtButton({ shopId, className }: { shopId: string; className?: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(remindDebtAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="contents">
      <input type="hidden" name="shopId" value={shopId} />
      <SubmitButton variant="secondary" className={className} pendingText="…" confirm="Отправить магазину напоминание о долге?" data-testid="remind-debt">
        <BellRing className="size-4" aria-hidden /> {t("Напомнить о долге")}
      </SubmitButton>
      <div className="col-span-full empty:hidden"><FormMessage state={state} /></div>
    </ActionForm>
  );
}
