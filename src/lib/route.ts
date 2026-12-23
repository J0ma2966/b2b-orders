import "server-only";
import { db } from "@/lib/db";
import { DELIVERY_ACTIVE, planRoute, routeEstimate, tashkentDay } from "@/lib/order-core";
import { OrderError } from "@/lib/orders";

type RouteOrder = { id: string; status: string; routeOrder: number | null; deliveryLat: number | null; deliveryLng: number | null; deliveryDate: Date | null };
type Point = { lat: number; lng: number };

// Порядок на сегодня: заказы, которые уже везут (в пути, проблема), — первыми;
// остальные — кратчайшим объездом от последней из них (или от склада)
function arrange<T extends RouteOrder>(orders: T[], start: Point | null, today: Date) {
  const todays = orders.filter((o) => !o.deliveryDate || o.deliveryDate <= today);
  const busy = todays.filter((o) => o.status !== "ASSIGNED");
  const last = [...busy].reverse().find((o) => o.deliveryLat != null && o.deliveryLng != null);
  const route = [...busy, ...planRoute(todays.filter((o) => o.status === "ASSIGNED"), last ? { lat: last.deliveryLat!, lng: last.deliveryLng! } : start)];
  const later = orders.filter((o) => o.deliveryDate && o.deliveryDate > today);
  return { route, later };
}

async function officeOf(supplierId: string): Promise<Point | null> {
  const s = await db.supplier.findUniqueOrThrow({ where: { id: supplierId }, select: { officeLat: true, officeLng: true } });
  return s.officeLat != null && s.officeLng != null ? { lat: s.officeLat, lng: s.officeLng } : null;
}

// Д2: доставки доставщика на сегодня в порядке объезда и предстоящие
export async function courierRoute(supplierId: string, courierId: string) {
  const [orders, start] = await Promise.all([
    db.order.findMany({
      where: { supplierId, courierId, status: { in: DELIVERY_ACTIVE } },
      include: { shop: true, items: { orderBy: { createdAt: "asc" } } },
      orderBy: [{ deliveryDate: "asc" }, { assignedAt: "asc" }],
    }),
    officeOf(supplierId),
  ]);
  return { ...arrange(orders, start, tashkentDay(new Date())), start };
}

// Сколько пути: от склада через все точки сегодняшнего маршрута, без ручного порядка — и с ним
export async function routeSaving(supplierId: string, courierId: string) {
  const { route, start } = await courierRoute(supplierId, courierId);
  const shortest = arrange(route.map((o) => ({ ...o, routeOrder: null })), start, tashkentDay(new Date())).route;
  return { now: routeEstimate(route, start).km, best: routeEstimate(shortest, start).km };
}

// Карта поставщика: маршрут дня каждого доставщика (тем же порядком, что видит доставщик)
export async function supplierRoutes(supplierId: string) {
  const today = tashkentDay(new Date());
  const [orders, start, doneToday] = await Promise.all([
    db.order.findMany({
      where: { supplierId, status: { in: DELIVERY_ACTIVE } },
      include: { shop: true, courier: true },
      orderBy: [{ deliveryDate: "asc" }, { assignedAt: "asc" }],
    }),
    officeOf(supplierId),
    db.order.groupBy({ by: ["courierId"], where: { supplierId, deliveredAt: { gte: today } }, _count: true }),
  ]);
  const done = new Map(doneToday.map((d) => [d.courierId, d._count]));
  const byCourier = new Map<string, typeof orders>();
  for (const o of orders) if (o.courierId) byCourier.set(o.courierId, [...(byCourier.get(o.courierId) ?? []), o]);
  const couriers = [...byCourier.values()]
    .map((list) => {
      const { route, later } = arrange(list, start, today);
      return { courier: list[0].courier!, route, later: later.length, done: done.get(list[0].courierId) ?? 0, manual: route.some((o) => o.routeOrder !== null), ...routeEstimate(route, start) };
    })
    .filter((c) => c.route.length > 0)
    .sort((a, b) => a.courier.fullName.localeCompare(b.courier.fullName, "ru"));
  const unassigned = orders.filter((o) => !o.courierId);
  return { start, couriers, unassigned };
}

// Поставщик: всем доставщикам — снова кратчайший порядок (ручной порядок сбрасывается)
export async function resetAllRoutes(supplierId: string) {
  await db.order.updateMany({ where: { supplierId, status: { in: DELIVERY_ACTIVE }, routeOrder: { not: null } }, data: { routeOrder: null } });
}

// Поднять или опустить точку: текущий порядок фиксируется целиком как ручной
export async function moveInRoute(supplierId: string, courierId: string, orderId: string, dir: -1 | 1) {
  const { route } = await courierRoute(supplierId, courierId);
  const i = route.findIndex((o) => o.id === orderId);
  if (i < 0) throw new OrderError("Заказ не найден");
  const j = i + dir;
  if (j < 0 || j >= route.length || route[i].status !== "ASSIGNED" || route[j].status !== "ASSIGNED") return;
  [route[i], route[j]] = [route[j], route[i]];
  const planned = route.filter((o) => o.status === "ASSIGNED");
  await db.$transaction(planned.map((o, k) => db.order.update({ where: { id: o.id }, data: { routeOrder: k + 1 } })));
}

export async function resetRoute(supplierId: string, courierId: string) {
  await db.order.updateMany({ where: { supplierId, courierId, status: { in: DELIVERY_ACTIVE } }, data: { routeOrder: null } });
}

// Порядок объезда целиком (мобильное приложение: точки перетаскивают). Принимаются только
// заказы «Назначен доставщику» из сегодняшнего маршрута; не названные идут следом по расстоянию.
export async function setRouteOrder(supplierId: string, courierId: string, orderIds: string[]) {
  const { route } = await courierRoute(supplierId, courierId);
  const planned = new Set(route.filter((o) => o.status === "ASSIGNED").map((o) => o.id));
  const ids = [...new Set(orderIds)];
  if (ids.some((id) => !planned.has(id))) throw new OrderError("Порядок можно менять только у заказов, которые ещё не в пути");
  await db.$transaction([
    db.order.updateMany({ where: { supplierId, courierId, status: "ASSIGNED" }, data: { routeOrder: null } }),
    ...ids.map((id, k) => db.order.update({ where: { id }, data: { routeOrder: k + 1 } })),
  ]);
}
