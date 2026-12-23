import type { T } from "@/lib/i18n/core";

// «18 км», «4,2 км» — до 10 км с одной цифрой после запятой
export function kmText(t: T, km: number) {
  const v = km < 10 ? km.toFixed(1).replace(".", ",").replace(",0", "") : String(Math.round(km));
  return t("{n} км", { n: v });
}

// «~35 мин», «~1 ч 10 мин»
export function durationText(t: T, minutes: number) {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return t("~{m} мин", { m });
  const h = Math.floor(m / 60);
  return m % 60 ? t("~{h} ч {m} мин", { h, m: m % 60 }) : t("~{h} ч", { h });
}
