// Расписание доставки поставщика: чистая логика без БД (покрыта тестами).
// Район делится между доставщиками, у каждого доставщика — свои дни выезда в этот район.
// Один день района — у одного доставщика.

import { ancestorChain, type TerritoryNode } from "./territory-core";

export type Assignment = { territoryId: string; courierId: string; weekdays: number[]; createdAt?: Date };

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const WEEKDAY_FULL = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

// Дни 1–7 без повторов, по порядку
export function normDays(days: Iterable<number>) {
  return [...new Set(days)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);
}

// Что видят магазин и заказы: дни района — объединение дней доставщиков (все семь = «каждый день», []),
// основной доставщик — у кого больше дней (при равенстве — кто раньше закреплён).
export function deriveTerritory(rows: Assignment[]): { weekdays: number[]; courierId: string | null } {
  if (rows.length === 0) return { weekdays: [], courierId: null };
  const union = normDays(rows.flatMap((r) => r.weekdays));
  const main = [...rows].sort((a, b) => b.weekdays.length - a.weekdays.length || (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0))[0];
  return { weekdays: union.length === 7 ? [] : union, courierId: main.courierId };
}

// Повторы: один и тот же день района отмечен у двух доставщиков
export function findConflicts(rows: Assignment[]) {
  const seen = new Map<string, string>();
  const out: { territoryId: string; weekday: number; courierIds: [string, string] }[] = [];
  for (const r of rows) {
    for (const d of normDays(r.weekdays)) {
      const key = `${r.territoryId}:${d}`;
      const other = seen.get(key);
      if (other && other !== r.courierId) out.push({ territoryId: r.territoryId, weekday: d, courierIds: [other, r.courierId] });
      else seen.set(key, r.courierId);
    }
  }
  return out;
}

// Кто везёт в этот район в этот день: доставщик с этим днём, иначе — основной
export function courierForDay(rows: Assignment[], weekday: number | null) {
  if (weekday !== null) {
    const hit = rows.find((r) => r.weekdays.includes(weekday));
    if (hit) return hit.courierId;
  }
  return deriveTerritory(rows).courierId;
}

// Самая точная территория поставщика, которая покрывает точку магазина (район точнее города)
export function matchTerritory<T>(shopTerritoryId: string, own: Map<string, T>, byId: Map<string, TerritoryNode>) {
  for (const t of ancestorChain(shopTerritoryId, byId)) {
    const hit = own.get(t.id);
    if (hit !== undefined) return { territoryId: t.id, value: hit };
  }
  return null;
}

// Дни «Пн · Чт» для уведомлений: части через « · » переводятся по отдельности
export function daysForText(days: number[], short: readonly string[]) {
  return days.length === 0 || days.length === 7 ? "Каждый день" : days.map((d) => short[d - 1]).join(" · ");
}
