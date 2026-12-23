"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { useT } from "@/lib/i18n/client";
import { LOAD_MAX, LOAD_STEP } from "@/lib/load-more";

// Подгрузка списка при прокрутке: когда пользователь доходит до конца, показываем ещё 10 карточек.
// Число показанных хранится в адресе (?n=…), поэтому счётчики корзины на карточках остаются верными
// после любого обновления страницы, а «Назад» возвращает к тому же месту списка.
export function LoadMore({ shown, total, basePath, params, step = LOAD_STEP }: { shown: number; total: number; basePath: string; params: Record<string, string | undefined>; step?: number }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const asked = useRef(0);
  const more = shown < total && shown < LOAD_MAX;

  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  q.set("n", String(shown + step));
  const href = `${basePath}?${q.toString()}`;

  const load = () => {
    if (asked.current >= shown + step) return;
    asked.current = shown + step;
    start(() => router.replace(href, { scroll: false }));
  };
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || !more || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && loadRef.current(), { rootMargin: "400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, shown]);

  if (!more) return total > step ? <p className="mt-4 text-center text-xs text-gray-500" data-testid="load-more-end">{t("Показаны все: {n}", { n: total })}</p> : null;
  return (
    <div ref={ref} className="mt-4 flex min-h-12 items-center justify-center" data-testid="load-more" data-shown={shown}>
      {pending ? (
        <span className="flex items-center gap-2 text-sm text-gray-500" role="status">
          <span className="size-5 animate-spin rounded-full border-2 border-gray-300 border-t-brand-600" aria-hidden />
          {t("Загрузка…")}
        </span>
      ) : (
        <button type="button" onClick={load} className="min-h-12 w-full max-w-sm rounded-xl bg-gray-50 px-5 text-[15px] font-semibold text-gray-800 ring-1 ring-gray-300 hover:bg-gray-100">
          {t("Показать ещё")}
        </button>
      )}
    </div>
  );
}
