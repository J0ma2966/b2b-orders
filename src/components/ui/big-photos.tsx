"use client";

import { ImageUp, Trash2, Undo2 } from "lucide-react";
import { cn } from "./index";
import { useT } from "@/lib/i18n/client";

// Фото товара крупно и по центру. Несколько фото — листаются пальцем.
// Под каждым — кнопки с рамкой и фоном: «Изменить фото» (если передан onReplace) и «Убрать».
// removed — фото отмечено к удалению (тогда вместо «Убрать» — «Вернуть»).
export function BigPhotos({
  items,
  onToggle,
  onReplace,
  removed,
  testId,
}: {
  items: { key: string; url: string; fresh?: boolean }[];
  onToggle: (key: string) => void;
  onReplace?: (key: string) => void;
  removed?: (key: string) => boolean;
  testId?: string;
}) {
  const t = useT();
  if (items.length === 0) return null;
  const many = items.length > 1;
  return (
    <ul
      className={cn("flex gap-3", many ? "-mx-4 snap-x snap-mandatory overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0" : "justify-center")}
      data-testid={testId}
    >
      {items.map((i, n) => {
        const off = removed?.(i.key) ?? false;
        return (
          <li key={i.key} className={cn("flex shrink-0 snap-center flex-col items-center gap-2.5", many ? "w-[80%] max-w-xs" : "w-full max-w-xs")}>
            <div className="relative w-full">
              <img
                src={i.url}
                alt=""
                className={cn("aspect-square w-full rounded-2xl bg-white object-contain shadow-sm ring-1 ring-gray-200 transition", off && "opacity-30 grayscale")}
              />
              {many && <span className="absolute top-2 left-2 rounded-full bg-gray-900/70 px-2 py-0.5 text-xs font-semibold text-white tabular-nums">{n + 1}/{items.length}</span>}
              {i.fresh && !off && <span className="absolute top-2 right-2 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">{t("Новое фото")}</span>}
              {off && <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 px-3 text-center text-sm font-semibold text-red-700">{t("Будет убрано при сохранении")}</span>}
            </div>
            <div className={cn("grid w-full gap-2", onReplace && !off ? "grid-cols-2" : "grid-cols-1")}>
              {onReplace && !off && (
                <button
                  type="button"
                  onClick={() => onReplace(i.key)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand-50 px-3 text-sm font-semibold text-brand-800 ring-1 ring-brand-200"
                  data-testid="photo-replace"
                >
                  <ImageUp className="size-4 shrink-0" aria-hidden />
                  {t("Изменить фото")}
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggle(i.key)}
                className={cn(
                  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold ring-1",
                  off ? "bg-surface text-gray-800 ring-gray-300" : "bg-red-50 text-red-700 ring-red-200",
                )}
                data-testid="photo-remove"
              >
                {off ? <Undo2 className="size-4 shrink-0" aria-hidden /> : <Trash2 className="size-4 shrink-0" aria-hidden />}
                {off ? t("Вернуть фото") : t("Убрать")}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
