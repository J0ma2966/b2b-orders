// Подгрузка списков по 10 карточек (см. components/ui/load-more.tsx)
export const LOAD_STEP = 10;
export const LOAD_MAX = 500;

/** Сколько карточек показать: ?n=30 (шаг 10, по умолчанию 10) */
// В кабинете поставщика длинные списки (товары, заказы, магазины, сотрудники) — по 15
export const SUPPLIER_STEP = 15;

export function shownFrom(sp: Record<string, string | string[] | undefined>, step = LOAD_STEP) {
  const n = Number(sp.n);
  if (!Number.isInteger(n) || n <= step) return step;
  return Math.min(LOAD_MAX, Math.ceil(n / step) * step);
}
