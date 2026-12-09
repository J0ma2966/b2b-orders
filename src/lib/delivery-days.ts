import type { T } from "@/lib/i18n/core";
import { isoWeekday, WEEKDAY_SHORT } from "@/lib/order-core";

// Подписи дней доставки для магазина: «Пн, Чт» / «Каждый день», «заказ до 17:00», ближайшая дата.
export function daysLabel(t: T, weekdays: number[]) {
  return weekdays.length === 0 || weekdays.length === 7 ? t("Каждый день") : weekdays.map((d) => t(WEEKDAY_SHORT[d - 1])).join(", ");
}

const short = {
  ru: new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "Asia/Tashkent" }),
  uz: new Intl.DateTimeFormat("uz-Latn-UZ", { day: "numeric", month: "short", timeZone: "Asia/Tashkent" }),
};

// «11 дек.» / «11-dek»
export function shortDate(t: T, d: Date) {
  return short[t.locale].format(d);
}

// «Чт, 11 дек.»
export function dayWithDate(t: T, d: Date) {
  return `${t(WEEKDAY_SHORT[isoWeekday(d) - 1])}, ${shortDate(t, d)}`;
}

// Одна строка для списка, корзины и оформления: «Пн, Чт · заказ до 17:00 · ближайшая Чт, 11.12.2026»
export function deliveryLine(t: T, terms: { weekdays: number[]; cutoffHour: number | null; dates: () => Date[] }, withCutoff = true) {
  const next = terms.dates()[0];
  return [
    daysLabel(t, terms.weekdays),
    withCutoff && terms.cutoffHour !== null ? t("заказ до {h}:00", { h: terms.cutoffHour }) : null,
    next ? t("ближайшая {date}", { date: dayWithDate(t, next) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
