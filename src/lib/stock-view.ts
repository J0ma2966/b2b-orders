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

// Свободный остаток по всем единицам товара, от крупной к мелкой: коробки, блоки, …, штуки.
// sum — сколько это стоит: каждая единица по своей цене (нет цены — по цене штуки).
export type StockRow = { unit: string; short: string; qty: number };
export function stockRows(base: StockUnit, units: StockUnit[]): { rows: StockRow[]; sum: number; noPrice: boolean } {
  let left = Math.max(0, round(base.physical - base.reserved));
  const piece = basePrice(base, units);
  const links = units.filter((u) => u.baseUnitId === base.id && u.isActive && u.baseQty && u.baseQty > 0).sort((a, b) => b.baseQty! - a.baseQty!);
  const rows: StockRow[] = [];
  let sum = 0;
  let noPrice = false;
  for (const u of links) {
    const n = Math.floor(left / u.baseQty!);
    if (n <= 0) continue;
    rows.push({ unit: unitName(u), short: unitShort(u), qty: n });
    left = round(left - n * u.baseQty!);
    const price = u.price ?? (piece !== null ? piece * u.baseQty! : null);
    if (price === null) noPrice = true;
    else sum += n * price;
  }
  if (left > 0 || rows.length === 0) {
    rows.push({ unit: unitName(base), short: unitShort(base), qty: left });
    if (left > 0) {
      if (piece === null) noPrice = true;
      else sum += left * piece;
    }
  }
  return { rows, sum: Math.round(sum), noPrice };
}

export type ProductStock = {
  rows: StockRow[][]; // по базовым единицам: «17 кор. + 1 бл. + 10 шт.»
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
    if (avail > 0) anyAvail = true;
    availValue += stockRows(b, units).sum;
    if (b.isActive && b.lowStockThreshold !== null && b.lowStockThreshold > 0 && avail < b.lowStockThreshold) low = true;
  }
  return {
    parts: bases.map((b) => stockParts(b, units)),
    rows: bases.map((b) => stockRows(b, units).rows),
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
