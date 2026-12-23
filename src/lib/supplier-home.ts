import "server-only";
import { db } from "@/lib/db";
import { supplierDebtStates } from "@/lib/accounts";
import { debtSummary, orderValue } from "@/lib/finance-core";
import { RECEIVED, tashkentDay } from "@/lib/order-core";
import { lowStockProductIds } from "@/lib/stock";

// Главная поставщика (сайт и мобильное API): выручка за сегодня, заказы по статусам, долги
// магазинов и «Сделать сейчас».

const TZ_OFFSET_MS = 5 * 3_600_000;
// Начало суток по Ташкенту (момент времени)
const dayStart = (now: Date, plusDays = 0) => new Date(tashkentDay(now, plusDays).getTime() - TZ_OFFSET_MS);

export const OPEN_STATUSES = ["PLACED", "ACCEPTED", "ASSEMBLING", "READY", "ASSIGNED", "IN_TRANSIT"] as const;

export async function supplierHomeData(supplierId: string, active: boolean, now = new Date()) {
  const [members, territories, orders, today, yesterday, debts] = await Promise.all([
    db.supplierMember.groupBy({ by: ["role"], where: { supplierId, isActive: true }, _count: true }),
    db.supplierTerritory.count({ where: { supplierId } }),
    db.order.groupBy({ by: ["status"], where: { supplierId, status: { in: [...OPEN_STATUSES] } }, _count: true }),
    // Выручка — как в отчёте «Продажи»: сумма заказа с поправками (корректировки, замены деньгами)
    db.order.findMany({ where: { supplierId, status: { in: RECEIVED }, completedAt: { gte: dayStart(now) } }, select: { total: true, correctionTotal: true } }),
    db.order.findMany({ where: { supplierId, status: { in: RECEIVED }, completedAt: { gte: dayStart(now, -1), lt: dayStart(now) } }, select: { total: true, correctionTotal: true } }),
    active ? supplierDebtStates(supplierId, { now }) : new Map(),
  ]);
  const byStatus = Object.fromEntries(orders.map((o) => [o.status, o._count])) as Record<string, number>;
  const sold = (rows: { total: unknown; correctionTotal: unknown }[]) => Math.round(rows.reduce((sum, o) => sum + orderValue(Number(o.total), Number(o.correctionTotal)), 0) * 100) / 100;
  const revenue = sold(today);
  const before = sold(yesterday);
  return {
    byStatus,
    inWork: (byStatus.ACCEPTED ?? 0) + (byStatus.ASSEMBLING ?? 0) + (byStatus.ASSIGNED ?? 0) + (byStatus.IN_TRANSIT ?? 0),
    members: Object.fromEntries(members.map((m) => [m.role, m._count])) as Record<string, number>,
    territories,
    revenue,
    ordersToday: today.length,
    revenueYesterday: before,
    // Изменение к вчера, %; null — вчера выручки не было
    change: before > 0 ? Math.round(((revenue - before) / before) * 100) : null,
    debts: debtSummary([...debts.values()]),
  };
}

export type TodoKey = "placed" | "problems" | "cancelRequests" | "overdueDebts" | "ready" | "myDeliveries" | "replacements" | "lowStock" | "overdueCommission";

export const TODO_LABEL: Record<TodoKey, string> = {
  placed: "Новые заказы ждут ответа",
  problems: "Проблемы доставки",
  cancelRequests: "Магазины просят отменить заказ",
  overdueDebts: "Просроченные долги магазинов",
  ready: "Готовы к доставке, доставщик не назначен",
  myDeliveries: "Мои доставки",
  replacements: "Заявки на замену",
  lowStock: "Товары на исходе",
  overdueCommission: "Просрочен счёт на комиссию",
};

export const TODO_URGENT: Record<TodoKey, boolean> = {
  placed: true,
  problems: true,
  cancelRequests: true,
  overdueDebts: true,
  ready: false,
  myDeliveries: false,
  replacements: false,
  lowStock: false,
  overdueCommission: true,
};

// Счётчики дел: для «Сделать сейчас» и значков на плитках главной
export async function supplierTodoCounts(supplierId: string, selfDeliverer: string | null): Promise<Record<TodoKey, number>> {
  const [placed, problems, cancelRequests, replacements, low, debts, overdueCommission, ready, myDeliveries] = await Promise.all([
    db.order.count({ where: { supplierId, status: "PLACED" } }),
    db.order.count({ where: { supplierId, status: "DELIVERY_PROBLEM" } }),
    db.order.count({ where: { supplierId, status: "NEEDS_CONFIRMATION" } }),
    db.replacement.count({ where: { supplierId, status: "NEW" } }),
    lowStockProductIds(supplierId),
    supplierDebtStates(supplierId),
    db.commissionInvoice.count({ where: { supplierId, status: "ISSUED", dueDate: { lt: new Date() } } }),
    db.order.count({ where: { supplierId, status: "READY" } }),
    selfDeliverer ? db.order.count({ where: { supplierId, courierId: selfDeliverer, status: { in: ["ASSIGNED", "IN_TRANSIT"] } } }) : 0,
  ]);
  const overdueDebts = [...debts.values()].filter((d) => d.tone === "overdue").length;
  return { placed, problems, cancelRequests, overdueDebts, ready, myDeliveries, replacements, lowStock: low.length, overdueCommission };
}

// П1: «Сделать сейчас» — что ждёт решения поставщика (только непустые пункты, по порядку)
export function todoItems(counts: Record<TodoKey, number>) {
  return (Object.keys(TODO_LABEL) as TodoKey[]).filter((k) => counts[k] > 0).map((key) => ({ key, count: counts[key], urgent: TODO_URGENT[key] }));
}

export async function supplierTodo(supplierId: string, selfDeliverer: string | null) {
  return todoItems(await supplierTodoCounts(supplierId, selfDeliverer));
}
