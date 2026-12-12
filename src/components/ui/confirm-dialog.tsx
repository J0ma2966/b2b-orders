"use client";

import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { cn } from "./index";
import { useT } from "@/lib/i18n/client";
import { tapHaptic } from "@/lib/native";

// Окно «Вы точно хотите…?» перед важными действиями (принять, отклонить, отменить, удалить).
// Своё окно вместо window.confirm: внутри Telegram и в части встроенных браузеров системное окно
// не показывается вовсе, и кнопка срабатывала без вопроса. ConfirmHost стоит в корневом layout,
// askConfirm можно вызвать из любого клиентского кода.

export type ConfirmInput = { text: string; danger?: boolean; okLabel?: string; cancelLabel?: string };
type Request = ConfirmInput & { id: number; resolve: (ok: boolean) => void };

const EVENT = "app-confirm";
let seq = 0;

export function askConfirm(input: ConfirmInput): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<Request>(EVENT, { detail: { ...input, id: ++seq, resolve } }));
  });
}

export function ConfirmHost() {
  const t = useT();
  const [req, setReq] = useState<Request | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const on = (e: Event) => {
      const next = (e as CustomEvent<Request>).detail;
      // Новый вопрос закрывает прежний как «нет»
      setReq((prev) => {
        prev?.resolve(false);
        return next;
      });
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  useEffect(() => {
    if (!req) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") answer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // answer меняется вместе с req
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  function answer(ok: boolean) {
    if (!req) return;
    if (ok) tapHaptic();
    req.resolve(ok);
    setReq(null);
  }

  if (!req) return null;
  return (
    <div className="fixed inset-0 z-[2100] flex items-end justify-center p-3 sm:items-center" data-testid="confirm-dialog">
      <div className="sheet-scrim absolute inset-0 bg-[#17132a]/55" onClick={() => answer(false)} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-text"
        className="relative w-full max-w-sm rounded-[1.75rem] bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink shadow-2xl"
      >
        <div className={cn("mb-3 grid size-11 place-items-center rounded-full", req.danger ? "bg-red-100 text-red-600" : "bg-brand-50 text-brand-600")}>
          <TriangleAlert className="size-6" strokeWidth={2.2} aria-hidden />
        </div>
        <p id="confirm-text" className="text-[17px] leading-snug font-semibold whitespace-pre-line">
          {req.text}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => answer(false)}
            className="min-h-12 rounded-xl bg-gray-100 px-3 font-semibold text-ink hover:bg-gray-200"
            data-testid="confirm-no"
          >
            {req.cancelLabel ?? t("Нет")}
          </button>
          <button
            ref={okRef}
            type="button"
            onClick={() => answer(true)}
            className={cn("min-h-12 rounded-xl px-3 font-semibold", req.danger ? "bg-red-600 text-white hover:bg-red-500" : "bg-brand-600 text-on-brand hover:bg-brand-500")}
            data-testid="confirm-yes"
          >
            {req.okLabel ?? t("Да")}
          </button>
        </div>
      </div>
    </div>
  );
}
