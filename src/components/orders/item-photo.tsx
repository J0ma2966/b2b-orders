"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

// Маленькое фото товара в строке заказа/корзины. Одинаковые названия («Конфет»)
// различаются только по фото, поэтому оно есть везде, а нажатие открывает его на весь экран.
export function ItemPhoto({ src, name, className }: { src: string | null; name: string; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const box = cn("relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-black/10 bg-white", className);
  if (!src) {
    return (
      <span className={cn(box, "bg-gray-100 text-[10px] leading-tight text-gray-400")} aria-hidden data-testid="item-photo-none">
        {t("нет фото")}
      </span>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t("Фото: {name}", { name })} className={box} data-testid="item-photo">
        <img src={src} alt="" loading="lazy" className="absolute inset-0 size-full object-contain p-0.5" />
      </button>
      {open &&
        createPortal(
          <div role="dialog" aria-modal="true" className="fixed inset-0 z-[1000] flex flex-col items-center justify-center gap-3 bg-black/90 p-4" onClick={() => setOpen(false)}>
            <img src={src} alt="" className="max-h-[85%] max-w-full object-contain" />
            <div className="max-w-full text-center text-base font-semibold break-words text-white">{name}</div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("Закрыть")}
              className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 grid size-11 place-items-center rounded-full border border-white/40 bg-white/15 text-2xl leading-none text-white"
            >
              ×
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
