"use client";

import { useActionState } from "react";
import { Send } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { sendActAction } from "./actions";

// «Отправить магазину»: итог акта приходит магазину уведомлением и в Telegram
export function SendActButton({ shopId, from, to }: { shopId: string; from: string; to: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(sendActAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-1.5">
      <input type="hidden" name="shopId" value={shopId} />
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="to" value={to} />
      <SubmitButton variant="secondary" className="min-h-13 w-full text-[15px]" pendingText="Отправляем…" confirm="Отправить магазину итог акта сверки?" data-testid="act-send">
        <Send className="size-4" aria-hidden /> {t("Отправить магазину")}
      </SubmitButton>
      <p className="text-center text-sm text-gray-600">{t("Магазин получит итог в уведомлениях и в Telegram")}</p>
      <FormMessage state={state} />
    </ActionForm>
  );
}
