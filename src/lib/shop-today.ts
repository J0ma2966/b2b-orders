import "server-only";
import { db } from "@/lib/db";
import type { OrderStatus } from "@/generated/prisma/enums";
import { accountState } from "@/lib/accounts";
import { orderStatusFilter, tashkentDay } from "@/lib/order-core";
import { reorderDue } from "@/lib/shop-today-core";

// Главная магазина «Сегодня»: деньги (долг, просрочка), что везут, что пора заказать снова

export const NO_MONEY = { debt: 0, prepaid: 0, overdue: [], overdueTotal: 0, nextDue: null };

export async function shopMoney(shopId: string) {
  const accounts = await db.shopAccount.findMany({ where: { shopId }, include: { supplier: { select: { id: true, displayName: true } } } });
  const states = await Promise.all(accounts.map((a) => accountState(db, shopId, a.supplierId)));
  const debt = accounts.reduce((s, a) => s + Math.max(0, Number(a.balance)), 0);
  const prepaid = accounts.reduce((s, a) => s + Math.max(0, -Number(a.balance)), 0);
  const overdue = accounts
    .map((a, i) => ({ supplier: a.supplier, amount: states[i].aging?.overdueAmount ?? 0, days: states[i].aging?.overdueDays ?? 0 }))
    .filter((r) => r.amount > 0)
    .sort((x, y) => y.amount - x.amount);
  const next = accounts
    .map((a, i) => ({ supplier: a.supplier, balance: Number(a.balance), due: states[i].aging?.dueDate ?? null }))
    .filter((r) => r.balance > 0 && r.due)
    .sort((x, y) => x.due!.getTime() - y.due!.getTime())[0];
  return { debt, prepaid, overdue, overdueTotal: overdue.reduce((s, r) => s + r.amount, 0), nextDue: (next ?? null) as typeof next | null };
}

// Заказы в работе по дате доставки: сегодня, завтра, позже (в пути — всегда «сегодня»)
export async function shopDeliveries(shopId: string, now = new Date()) {
  const orders = await db.order.findMany({
    where: { shopId, status: orderStatusFilter("active") },
    select: { id: true, number: true, status: true, total: true, deliveryDate: true, supplier: { select: { displayName: true } }, courier: { select: { fullName: true, phone: true } } },
    orderBy: [{ deliveryDate: "asc" }, { placedAt: "asc" }],
  });
  const today = tashkentDay(now).getTime();
  const tomorrow = tashkentDay(now, 1).getTime();
  return orders.map((o) => {
    const day = o.deliveryDate?.getTime() ?? null;
    const when = o.status === "IN_TRANSIT" || (day !== null && day <= today) ? "today" : day === tomorrow ? "tomorrow" : "later";
    return { ...o, total: Number(o.total), when } as const;
  });
}

// «Пора заказать»: товары, которые магазин берёт регулярно, и срок очередного заказа подошёл
export async function reorderHints(shopId: string, supplierIds: string[], now = new Date(), take = 8) {
  if (supplierIds.length === 0) return [];
  const since = new Date(now.getTime() - 120 * 86_400_000);
  const items = await db.orderItem.findMany({
    where: {
      kind: "REGULAR",
      order: { shopId, supplierId: { in: supplierIds }, status: { in: ["COMPLETED", "PARTIALLY_ACCEPTED"] }, placedAt: { gte: since } },
    },
    select: { productUnitId: true, qty: true, acceptedQty: true, order: { select: { id: true, placedAt: true } }, productUnit: { select: { productId: true } } },
  });
  // Если товар уже в работе (заказан, но ещё не привезли) — не напоминаем
  const open = await db.orderItem.findMany({
    where: { order: { shopId, status: { in: [...(orderStatusFilter("active") as { in: OrderStatus[] }).in, "DRAFT"] } } },
    select: { productUnit: { select: { productId: true } } },
  });
  const busy = new Set(open.map((o) => o.productUnit.productId));
  const due = reorderDue(
    items
      .filter((i) => i.order.placedAt && !busy.has(i.productUnit.productId))
      .map((i) => ({ productId: i.productUnit.productId, unitId: i.productUnitId, orderId: i.order.id, at: i.order.placedAt!, qty: Number(i.acceptedQty ?? i.qty) })),
    now,
  ).slice(0, take);
  return due;
}

// «Заказать как в прошлый раз»: последний полученный заказ у каждого поставщика (до трёх)
export async function lastOrders(shopId: string, supplierIds: string[], take = 3) {
  if (supplierIds.length === 0) return [];
  const orders = await db.order.findMany({
    where: { shopId, supplierId: { in: supplierIds }, status: { in: ["COMPLETED", "PARTIALLY_ACCEPTED"] } },
    orderBy: { placedAt: "desc" },
    distinct: ["supplierId"],
    take,
    select: {
      id: true,
      number: true,
      total: true,
      placedAt: true,
      supplier: { select: { displayName: true } },
      items: { where: { kind: "REGULAR" }, select: { productName: true }, orderBy: { createdAt: "asc" } },
    },
  });
  return orders.map((o) => ({ ...o, total: Number(o.total), names: o.items.map((i) => i.productName) }));
}
