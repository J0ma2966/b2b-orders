import "server-only";
import type { T } from "@/lib/i18n/core";
import { unitName } from "@/lib/catalog";
import type { ImportPlan } from "@/lib/catalog-import";
import { IMPORT_COLUMNS, type ImportRow } from "@/lib/catalog-import-core";

// Загрузка каталога из Excel для мобильного API: шаг 1 — проверка файла, шаг 2 — применение.
// Между шагами приложение хранит payload (разобранные строки) и отправляет его обратно:
// на сервере он разбирается и проверяется заново, как на сайте.

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

export function importPayload(rows: ImportRow[]) {
  return [[...IMPORT_COLUMNS], ...rows.map((r) => [r.sku, r.name, r.category, unitName(r.unit), r.price, r.income, r.brand, r.description])];
}

export function planDto(plan: ImportPlan) {
  return {
    // Новые товары (названия)
    newProducts: plan.newProducts,
    // Новые единицы у существующих товаров («Товар · единица»)
    newUnits: plan.newUnits,
    // Изменения цен; drop — снижение на 30% и больше, уйдёт на проверку администратору
    prices: plan.prices,
    // Приход на склад
    incomes: plan.incomes,
    // Строк без изменений
    unchanged: plan.unchanged,
  };
}

export function rowErrors(errors: string[], t: T) {
  return errors.map((e) => t(e));
}
