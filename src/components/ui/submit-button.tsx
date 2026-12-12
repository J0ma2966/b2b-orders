"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";
import { Button } from "./index";
import { useActionFormPending } from "./action-form";
import { useT } from "@/lib/i18n/client";
import { askConfirm } from "./confirm-dialog";

export function SubmitButton({
  children,
  pendingText = "Сохранение…",
  confirm,
  ...props
}: ComponentProps<typeof Button> & { pendingText?: string; confirm?: string }) {
  const t = useT();
  const status = useFormStatus();
  const actionPending = useActionFormPending();
  const pending = status.pending || actionPending;
  return (
    <Button
      type="submit"
      disabled={pending || props.disabled}
      {...props}
      onClick={(e) => {
        props.onClick?.(e);
        // Подтверждение важных действий (ТЗ п. 86): своё окно «Вы точно…?», после «Да» форма
        // отправляется этой же кнопкой (её name/value попадают в данные формы)
        if (!confirm || e.defaultPrevented) return;
        e.preventDefault();
        const button = e.currentTarget;
        askConfirm({ text: t(confirm), danger: props.variant === "danger" }).then((ok) => {
          if (ok && button.isConnected) button.form?.requestSubmit(button);
        });
      }}
    >
      {pending ? t(pendingText) : children}
    </Button>
  );
}
