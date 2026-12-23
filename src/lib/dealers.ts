import "server-only";
import { db } from "@/lib/db";
import { periodRange } from "./report-core";
import { orderValue } from "./finance-core";
import { dealerMoney, debtOwner, droppedShops, type DebtOwner } from "./dealer-core";

const RECEIVED = ["COMPLETED", "PARTIALLY_ACCEPTED"] as const;
const n = (v: { toString(): string } | null | undefined) => (v == null ? 0 : Number(v.toString()));

// Этот и прошлый месяц по Ташкенту — для продаж и «стали брать меньше»
export function monthRanges(now = new Date()) {
  const cur = periodRange("month", now);
  const prev = periodRange("month", new Date(cur.from.getTime() - 1));
  return { cur, prev };
}

// Обзор дилеров для завода: районы, наценка, продажи, магазины, деньги (взял / сдал / должен)
export async function dealersOverview(supplierId: string, owner: DebtOwner | null, now = new Date()) {
  const mode = debtOwner(owner);
  const { cur, prev } = monthRanges(now);
  const dealers = await db.dealer.findMany({
    where: { supplierId },
    include: { user: { select: { id: true, fullName: true, phone: true } } },
    orderBy: { createdAt: "asc" },
  });
  const ids = dealers.map((d) => d.userId);
  if (ids.length === 0) return { mode, dealers: [] as DealerRow[] };
  const [orders, handed, places] = await Promise.all([
    db.order.findMany({
      where: { supplierId, courierId: { in: ids }, status: { in: [...RECEIVED] } },
      select: { courierId: true, shopId: true, total: true, correctionTotal: true, completedAt: true, receivedMethod: true, receivedAmount: true, shop: { select: { name: true } } },
    }),
    db.cashHandover.groupBy({ by: ["courierId"], where: { supplierId, courierId: { in: ids } }, _sum: { amount: true } }),
    db.deliveryAssignment.findMany({ where: { supplierId, courierId: { in: ids } }, select: { courierId: true, territory: { select: { territory: { select: { name: true } } } } } }),
  ]);
  const rows: DealerRow[] = dealers.map((d) => {
    const mine = orders.filter((o) => o.courierId === d.userId);
    const value = (o: (typeof mine)[number]) => orderValue(n(o.total), n(o.correctionTotal));
    const inRange = (o: (typeof mine)[number], r: { from: Date; to: Date }) => !!o.completedAt && o.completedAt >= r.from && o.completedAt < r.to;
    const shops = new Map<string, { id: string; name: string; now: number; before: number }>();
    for (const o of mine) {
      const s = shops.get(o.shopId) ?? { id: o.shopId, name: o.shop.name, now: 0, before: 0 };
      if (inRange(o, cur)) s.now += value(o);
      if (inRange(o, prev)) s.before += value(o);
      shops.set(o.shopId, s);
    }
    const money = dealerMoney(mode, {
      goods: mine.reduce((s, o) => s + value(o), 0),
      collected: mine.filter((o) => o.receivedMethod === "CASH").reduce((s, o) => s + n(o.receivedAmount), 0),
      handed: n(handed.find((h) => h.courierId === d.userId)?._sum.amount),
    });
    return {
      id: d.id,
      userId: d.userId,
      name: d.user.fullName,
      phone: d.user.phone,
      markup: n(d.markupPercent),
      districts: [...new Set(places.filter((p) => p.courierId === d.userId).map((p) => p.territory.territory.name))],
      salesNow: [...shops.values()].reduce((s, x) => s + x.now, 0),
      salesBefore: [...shops.values()].reduce((s, x) => s + x.before, 0),
      shops: [...shops.values()].sort((a, b) => b.now - a.now),
      dropped: droppedShops([...shops.values()]),
      money,
    };
  });
  return { mode, dealers: rows };
}

export type DealerRow = {
  id: string;
  userId: string;
  name: string;
  phone: string;
  markup: number;
  districts: string[];
  salesNow: number;
  salesBefore: number;
  shops: { id: string; name: string; now: number; before: number }[];
  dropped: { id: string; name: string; now: number; before: number }[];
  money: { taken: number; returned: number; owes: number };
};

// Кого можно сделать дилером: доставщики и развозящие сами сотрудники, ещё не дилеры
export async function dealerCandidates(supplierId: string) {
  const [members, dealers] = await Promise.all([
    db.supplierMember.findMany({
      where: { supplierId, isActive: true, OR: [{ role: "COURIER" }, { delivers: true }] },
      include: { user: { select: { id: true, fullName: true, phone: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.dealer.findMany({ where: { supplierId }, select: { userId: true } }),
  ]);
  return members.filter((m) => !dealers.some((d) => d.userId === m.userId)).map((m) => ({ userId: m.userId, name: m.user.fullName, phone: m.user.phone }));
}
