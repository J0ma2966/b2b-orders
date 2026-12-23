// «Пора заказать» — чистая логика без базы (тестируется отдельно).
// По каждому товару: в скольких заказах он был, средний промежуток между заказами и сколько дней прошло с последнего.
// Напоминаем, если товар брали хотя бы 2 раза и прошло не меньше обычного промежутка.

export type ReorderLine = { productId: string; unitId: string; orderId: string; at: Date; qty: number };
export type ReorderHint = { productId: string; unitId: string; lastQty: number; everyDays: number; sinceDays: number; orders: number };

const DAY = 86_400_000;

export function reorderDue(lines: ReorderLine[], now: Date): ReorderHint[] {
  const byProduct = new Map<string, ReorderLine[]>();
  for (const l of lines) byProduct.set(l.productId, [...(byProduct.get(l.productId) ?? []), l]);
  const out: (ReorderHint & { score: number })[] = [];
  for (const [productId, rows] of byProduct) {
    // Один заказ — одна дата (в заказе товар мог быть в нескольких единицах)
    const byOrder = new Map<string, Date>();
    for (const r of rows) byOrder.set(r.orderId, r.at);
    const dates = [...byOrder.values()].sort((a, b) => a.getTime() - b.getTime());
    if (dates.length < 2) continue;
    const first = dates[0].getTime();
    const last = dates[dates.length - 1].getTime();
    const everyDays = Math.max(1, Math.round((last - first) / DAY / (dates.length - 1)));
    const sinceDays = Math.floor((now.getTime() - last) / DAY);
    if (sinceDays < everyDays) continue;
    // Слишком давно (больше 4 обычных промежутков) — видимо, перестали брать
    if (sinceDays > everyDays * 4 + 7) continue;
    // Единица и количество — как в последнем заказе (самая крупная по количеству строка)
    const lastRows = rows.filter((r) => r.at.getTime() === last);
    const main = lastRows.reduce((a, b) => (b.qty > a.qty ? b : a));
    out.push({ productId, unitId: main.unitId, lastQty: main.qty, everyDays, sinceDays, orders: dates.length, score: sinceDays / everyDays + dates.length / 10 });
  }
  return out.sort((a, b) => b.score - a.score).map((h) => ({ productId: h.productId, unitId: h.unitId, lastQty: h.lastQty, everyDays: h.everyDays, sinceDays: h.sinceDays, orders: h.orders }));
}
