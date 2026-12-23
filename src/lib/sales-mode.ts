import type { SalesMode } from "@/generated/prisma/enums";

// Ответы на «Как вы продаёте?» (регистрация поставщика, профиль компании, меню — src/app/supplier/nav.ts)
export const SALES_MODES: { value: SalesMode; label: string; hint: string }[] = [
  { value: "SELF", label: "Сам развожу магазинам", hint: "Без доставщиков: принимаете заказ и везёте сами" },
  { value: "COURIERS", label: "Через доставщиков", hint: "Ваши доставщики развозят заказы и сдают вам деньги" },
  { value: "DEALERS", label: "Через дилеров", hint: "У каждого района свой дилер со своей наценкой; завод видит его продажи и деньги" },
];

export function parseSalesMode(v: unknown): SalesMode | null {
  return SALES_MODES.some((m) => m.value === v) ? (v as SalesMode) : null;
}
