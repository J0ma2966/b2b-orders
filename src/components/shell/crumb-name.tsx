"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

// Точное имя текущей страницы для пути «Где я»: «Заказ №1049», «Магазин «Oila»».
// Страница кладёт <CrumbName name=…/>, строка «Где я» в каркасе показывает его вместо общего «Заказ».
let current: { path: string; name: string } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function CrumbName({ name }: { name: string }) {
  const path = usePathname() ?? "";
  useEffect(() => {
    current = { path, name };
    emit();
    return () => {
      if (current?.path === path) current = null;
      emit();
    };
  }, [path, name]);
  return null;
}

export function useCrumbName(pathname: string) {
  const v = useSyncExternalStore(subscribe, () => current, () => null);
  return v && v.path === pathname ? v.name : null;
}
