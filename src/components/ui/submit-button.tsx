"use client";

import { useFormStatus } from "react-dom";
import { useEffect, useRef, useState, type ComponentProps, type MouseEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "./index";
import { useActionFormPending } from "./action-form";
import { useT } from "@/lib/i18n/client";
import { askConfirm } from "./confirm-dialog";

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// Кнопка отправки формы. Сразу после нажатия — крутилка на самой кнопке, и повторно её (и другие кнопки
// этой формы) не нажать, пока сервер не ответит: двойное нажатие не создаёт два товара или два заказа.
// Экран целиком не блокируется. Плюс одноразовый ключ _once — сервер отбросит повтор (src/lib/once.ts).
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
  // Нажали, а React ещё не успел показать «идёт отправка» — уже считаем кнопку занятой
  const [locked, setLocked] = useState(false);
  const [wasPending, setWasPending] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  // Отправка закончилась — кнопка снова доступна (меняем состояние прямо при отрисовке, без эффекта)
  if (pending !== wasPending) {
    setWasPending(pending);
    if (!pending && locked) setLocked(false);
  }
  useEffect(() => {
    const form = ref.current?.form;
    if (!pending && !locked && form) delete form.dataset.busy;
    if (pending || !locked) return;
    // Отправка так и не началась (например, форма не прошла проверку) — разблокируем
    const timer = setTimeout(() => {
      if (form) delete form.dataset.busy;
      setLocked(false);
    }, 4000);
    return () => clearTimeout(timer);
  }, [pending, locked]);
  const busy = pending || locked;

  function lock(button: HTMLButtonElement) {
    const form = button.form;
    if (form) {
      form.dataset.busy = "1";
      // Одноразовый ключ этой отправки: сервер не примет второй запрос с тем же ключом
      let once = form.querySelector<HTMLInputElement>('input[name="_once"]');
      if (!once) {
        once = document.createElement("input");
        once.type = "hidden";
        once.name = "_once";
        form.prepend(once);
      }
      once.value = newKey();
    }
    setLocked(true);
  }

  return (
      <Button
        ref={ref}
        type="submit"
        aria-busy={busy || undefined}
        {...props}
        // disabled — только когда отправка уже идёт: если выключить кнопку прямо в момент нажатия,
        // браузер может не отправить форму. До этого повтор отсекает отметка data-busy на форме.
        disabled={pending || props.disabled}
        onClick={(e: MouseEvent<HTMLButtonElement>) => {
          const button = e.currentTarget;
          // Форма уже отправляется (нажали другую кнопку или дважды подряд) — ничего не делаем
          if (button.form?.dataset.busy) {
            e.preventDefault();
            return;
          }
          props.onClick?.(e);
          if (e.defaultPrevented) return;
          // Подтверждение важных действий (ТЗ п. 86): своё окно «Вы точно…?», после «Да» форма
          // отправляется этой же кнопкой (её name/value попадают в данные формы)
          if (confirm) {
            e.preventDefault();
            askConfirm({ text: t(confirm), danger: props.variant === "danger" }).then((ok) => {
              if (!ok || !button.isConnected || button.form?.dataset.busy) return;
              if (button.form && !button.form.checkValidity()) return button.form.reportValidity();
              lock(button);
              button.form?.requestSubmit(button);
            });
            return;
          }
          // Неверно заполненная форма не отправится — тогда и блокировать нечего
          if (button.form && !button.form.checkValidity()) return;
          lock(button);
        }}
      >
        {busy ? (
          <>
            <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
            {t(pendingText)}
          </>
        ) : (
          children
        )}
      </Button>
  );
}
