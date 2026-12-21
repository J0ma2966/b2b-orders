// Главная плитками: значки на плитках разделов. Без обращений к базе — покрыто тестами.
// Цвета: красный — срочно, жёлтый — скоро, синий — для сведения, зелёный «новое» — новый раздел.
import type { TodoKey } from "@/lib/supplier-home";

export type TileBadge = { tone: "red" | "amber" | "blue" | "green"; n?: number; text?: string };

// Разделы, появившиеся с новым кабинетом, отмечены «новое» до этой даты
export const NEW_TILES = ["/supplier/income", "/supplier/money"];
export const NEW_UNTIL = new Date("2027-02-01T00:00:00+05:00");

export function tileBadges(c: Record<TodoKey, number>, now = new Date()): Record<string, TileBadge> {
  const out: Record<string, TileBadge> = {};
  const urgentOrders = c.problems + c.cancelRequests;
  if (urgentOrders) out["/supplier/orders"] = { tone: "red", n: urgentOrders };
  else if (c.placed) out["/supplier/orders"] = { tone: "amber", n: c.placed };
  if (c.myDeliveries) out["/supplier/delivery"] = { tone: "blue", n: c.myDeliveries };
  if (c.replacements) out["/supplier/replacements"] = { tone: "amber", n: c.replacements };
  if (c.lowStock) out["/supplier/catalog"] = { tone: "amber", n: c.lowStock };
  if (c.overdueDebts) out["/supplier/shops"] = { tone: "red", n: c.overdueDebts };
  if (c.overdueCommission) out["/supplier/commission"] = { tone: "red", n: c.overdueCommission };
  if (now < NEW_UNTIL) for (const href of NEW_TILES) out[href] ??= { tone: "green", text: "новое" };
  return out;
}
