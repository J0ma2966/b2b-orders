// Склад одним взглядом: «12 кор. + 5 шт.», стоимость остатка, состояние товара.
// Без обращений к базе — покрыто тестами (tests/stock-view.test.ts).
import type { UnitKind } from "@/generated/prisma/enums";
import { formatQty, unitName } from "./catalog";

export type StockUnit = {
  id: string;
  kind: UnitKind;
  customName: string;
  price: number | null;
  physical: number;
  reserved: number;
  baseUnitId: string | null;
  baseQty: number | null;
  isActive: boolean;
  lowStockThreshold: number | null;
};

// Короткие подписи для строки остатка
const SHORT: Partial<Record<UnitKind, string>> = { BOX: "кор.", BLOCK: "бл.", PACK: "уп." };
export function unitShort(u: { kind: UnitKind; customName: string }) {
  return SHORT[u.kind] ?? unitName(u);
}

export type StockPart = { qty: number; unit: string };

// Самая крупная связанная единица базовой («коробка = 24 шт.»)
function biggestLink(base: StockUnit, units: StockUnit[]) {
  return units
    .filter((u) => u.baseUnitId === base.id && u.baseQty && u.baseQty > 0)
    .sort((a, b) => b.baseQty! - a.baseQty!)[0];
}

// Доступный остаток базовой единицы, разложенный на крупные + мелкие: 293 шт. при коробке 24 → 12 кор. + 5 шт.
export function stockParts(base: StockUnit, units: StockUnit[]): StockPart[] {
  const avail = Math.max(0, round(base.physical - base.reserved));
  const link = biggestLink(base, units);
  if (!link || avail < link.baseQty!) return [{ qty: avail, unit: unitShort(base) }];
  const big = Math.floor(avail / link.baseQty!);
  const rest = round(avail - big * link.baseQty!);
  const parts = [{ qty: big, unit: unitShort(link) }];
  if (rest > 0) parts.push({ qty: rest, unit: unitShort(base) });
  return parts;
}

// Цена одной базовой единицы: своя или из цены коробки (110 000 / 24)
export function basePrice(base: StockUnit, units: StockUnit[]) {
  if (base.price !== null && base.price > 0) return base.price;
  const link = units.find((u) => u.baseUnitId === base.id && u.baseQty && u.price);
  return link ? link.price! / link.baseQty! : null;
}

export type ProductStock = {
  parts: StockPart[][]; // по базовым единицам (обычно одна)
  value: number; // остаток на складе в деньгах (физический × цена)
  availValue: number; // показанный остаток (свободный, без брони) в деньгах
  noPrice: boolean; // есть остаток без цены — в сумму не вошёл
  state: "ok" | "low" | "empty";
};

export function productStock(units: StockUnit[]): ProductStock {
  const bases = units.filter((u) => !u.baseUnitId);
  let value = 0;
  let availValue = 0;
  let noPrice = false;
  let anyAvail = false;
  let low = false;
  for (const b of bases) {
    const price = basePrice(b, units);
    if (b.physical > 0) {
      if (price === null) noPrice = true;
      else value += b.physical * price;
    }
    const avail = b.physical - b.reserved;
    // Как на экране: коробки по цене коробки, остаток штук по цене штуки
    if (avail > 0) {
      const link = biggestLink(b, units);
      const big = link?.price && avail >= link.baseQty! ? Math.floor(avail / link.baseQty!) : 0;
      const rest = avail - big * (link?.baseQty ?? 0);
      availValue += big * (link?.price ?? 0) + (price !== null ? rest * price : 0);
    }
    if (avail > 0) anyAvail = true;
    if (b.isActive && b.lowStockThreshold !== null && b.lowStockThreshold > 0 && avail < b.lowStockThreshold) low = true;
  }
  return {
    parts: bases.map((b) => stockParts(b, units)),
    value: Math.round(value),
    availValue: Math.round(availValue),
    noPrice,
    state: !anyAvail ? "empty" : low ? "low" : "ok",
  };
}

// Приход: «2 коробки и 5 шт.» → 53 шт. в базовой единице
export function incomeQty(boxes: number | null, pieces: number | null, ratio: number | null) {
  const b = boxes ?? 0;
  const p = pieces ?? 0;
  if (!Number.isFinite(b) || !Number.isFinite(p) || b < 0 || p < 0) return NaN;
  if (b > 0 && !ratio) return NaN;
  return round(b * (ratio ?? 0) + p);
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

// «12 кор. + 5 шт.» (подписи переводит t)
export function stockText(parts: StockPart[], t: (s: string) => string = (s) => s) {
  return parts.map((p) => `${formatQty(p.qty)} ${t(p.unit)}`).join(" + ");
}

export { biggestLink };
