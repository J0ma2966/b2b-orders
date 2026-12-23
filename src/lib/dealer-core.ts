// Дилеры завода (этап 6, пилот): деньги дилера, цены дилера, магазины, которые стали брать меньше.
// Без обращений к базе — покрыто тестами (tests/dealer-core.test.ts).

export type DebtOwner = "FACTORY" | "DEALER";

export const DEBT_OWNER: Record<DebtOwner, { label: string; hint: string }> = {
  FACTORY: {
    label: "Долг магазина — заводу",
    hint: "Магазин должен заводу. Дилер развозит и сдаёт заводу собранные деньги; должен столько, сколько собрал и ещё не сдал.",
  },
  DEALER: {
    label: "Долг магазина — дилеру",
    hint: "Магазин должен дилеру. Дилер должен заводу за весь взятый товар, пока не сдаст деньги, сколько бы ни собрал с магазинов.",
  },
};

// Не выбрано — считаем как раньше: долг магазина заводу
export function debtOwner(v: DebtOwner | null | undefined): DebtOwner {
  return v ?? "FACTORY";
}

// Деньги дилера: взял товара (по ценам завода), сдал денег заводу, должен
export function dealerMoney(owner: DebtOwner, m: { goods: number; collected: number; handed: number }) {
  const owes = owner === "DEALER" ? m.goods - m.handed : m.collected - m.handed;
  return { taken: round(m.goods), returned: round(m.handed), owes: round(Math.max(0, owes)) };
}

export function dealerPrice(factoryPrice: number, markupPercent: number) {
  return Math.round(factoryPrice * (1 + markupPercent / 100));
}

// Магазин стал брать меньше: в прошлом месяце брал, в этом — меньше половины
export function droppedShops<S extends { now: number; before: number }>(shops: S[]) {
  return shops.filter((s) => s.before > 0 && s.now < s.before / 2).sort((a, b) => b.before - b.now - (a.before - a.now));
}

export function parseMarkup(v: string): number | null {
  const n = Number(v.replace(",", ".").replace(/\s|%/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= 500 ? Math.round(n * 100) / 100 : null;
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}
