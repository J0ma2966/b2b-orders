import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { accountState } from "@/lib/accounts";
import { cashOrdersSince, courierCash } from "@/lib/cash";
import { fileUrl } from "@/lib/storage-url";
import { courierRoute } from "@/lib/route";
import { handsOverCash } from "@/lib/supplier-roles";
import { allowsFraction, CLOSED, ORDER_STATUS_LABEL, RECEIVED, yandexRouteUrl } from "@/lib/order-core";
import type { CourierAuth } from "./auth";
import { ApiError } from "./http";

// Данные доставщика для мобильного API. GET /courier/deliveries отдаёт всё, что нужно на день,
// одним ответом: приложение сохраняет его и работает в дороге без связи.

const num = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? null : Number(v));
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;

type DeliveryRow = Prisma.OrderGetPayload<{ include: { shop: true; items: { include: { productUnit: true } } } }>;

async function deliveryDto(o: DeliveryRow, t: T) {
  const active = !CLOSED.includes(o.status);
  // Долг и кредит магазина нужны на приёмке: сколько денег обязательно получить
  const state = active ? await accountState(db, o.shopId, o.supplierId) : null;
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    statusText: t(ORDER_STATUS_LABEL[o.status]),
    closed: !active,
    shop: { id: o.shopId, name: o.shop.name, address: o.shop.address, phone: o.shop.phone, phone2: o.shop.phone2, lat: o.shop.lat, lng: o.shop.lng },
    deliveryAddress: o.deliveryAddress,
    deliveryLat: o.deliveryLat,
    deliveryLng: o.deliveryLng,
    contactName: o.contactName,
    contactPhone: o.contactPhone,
    comment: o.comment,
    deliveryDate: day(o.deliveryDate),
    paymentMethod: o.paymentMethod,
    total: num(o.total),
    items: o.items.map((i) => ({
      id: i.id,
      // REGULAR — обычная, FORCED — добавлена поставщиком, BONUS — подарок (бесплатно)
      kind: i.kind,
      name: i.productName,
      unitLabel: t(i.unitLabel),
      price: num(i.price),
      qty: num(i.qty),
      fraction: allowsFraction(i.productUnit.kind),
      deliveredQty: numOrNull(i.deliveredQty),
      acceptedQty: numOrNull(i.acceptedQty),
    })),
    account: state && {
      balance: state.balance,
      creditAllowed: state.terms.creditAllowed,
      creditLimit: state.terms.creditLimit,
      overdue: !!state.terms.overdue,
    },
    cancelRequestReason: o.status === "NEEDS_CONFIRMATION" ? o.cancelRequestReason : null,
    problemReason: o.problemReason,
    problemNote: o.problemNote,
    problemPhotos: o.problemPhotoPaths.map((p) => fileUrl(p)!),
    assignedAt: iso(o.assignedAt),
    inTransitAt: iso(o.inTransitAt),
    completedAt: iso(o.completedAt),
    updatedAt: iso(o.updatedAt),
    receipt: RECEIVED.includes(o.status) || o.receivedAmount !== null
      ? { orderedTotal: numOrNull(o.orderedTotal), receivedAmount: numOrNull(o.receivedAmount), receivedMethod: o.receivedMethod, orderDebt: numOrNull(o.orderDebt) }
      : null,
    can: {
      start: o.status === "ASSIGNED",
      confirm: o.status === "IN_TRANSIT",
      problem: o.status === "IN_TRANSIT",
      notDelivered: o.status === "IN_TRANSIT" || o.status === "DELIVERY_PROBLEM",
    },
  };
}

const withUnits = { shop: true, items: { include: { productUnit: true }, orderBy: { createdAt: "asc" as const } } };

async function loadDeliveries(ids: string[]) {
  const rows = await db.order.findMany({ where: { id: { in: ids } }, include: withUnits });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is DeliveryRow => !!r);
}

export async function replacementsView(ctx: CourierAuth, t: T) {
  const me = ctx.user.id;
  const rows = await db.replacement.findMany({
    where: { supplierId: ctx.supplier.id, OR: [{ courierId: me, status: "ASSIGNED" }, { status: { in: ["APPROVED", "ASSIGNED"] }, newOrder: { courierId: me } }] },
    include: { shop: true, order: { select: { number: true } }, newOrder: { select: { id: true, number: true } } },
    orderBy: { assignedAt: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    status: r.status,
    shop: { id: r.shopId, name: r.shop.name, address: r.shop.address, phone: r.shop.phone, lat: r.shop.lat, lng: r.shop.lng },
    productName: r.productName,
    unitLabel: t(r.unitLabel),
    qty: num(r.qty),
    reason: r.reason,
    comment: r.comment,
    photos: r.photoPaths.map((p) => fileUrl(p)!),
    orderNumber: r.order.number,
    // Замену везут вместе с этим заказом
    withOrderId: r.newOrder?.id ?? null,
    withOrderNumber: r.newOrder?.number ?? null,
    assignedAt: iso(r.assignedAt),
  }));
}

export async function cashView(ctx: CourierAuth) {
  const cash = await courierCash(ctx.supplier.id, ctx.user.id);
  // Владелец развозит сам: наличные сразу его, сдавать некому
  const handsOver = handsOverCash(ctx.membership.role);
  const [orders, handovers] = await Promise.all([
    cashOrdersSince(ctx.supplier.id, ctx.user.id, handsOver ? (cash.lastHandover?.createdAt ?? null) : null),
    db.cashHandover.findMany({ where: { supplierId: ctx.supplier.id, courierId: ctx.user.id }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  return {
    handsOver,
    // Наличные на руках: получено при приёмке минус сданное поставщику
    onHand: cash.onHand,
    today: cash.today,
    todayOrders: cash.todayOrders,
    orders: orders.map((o) => ({ id: o.id, number: o.number, shopName: o.shop.name, amount: num(o.receivedAmount), completedAt: iso(o.completedAt) })),
    handovers: handovers.map((h) => ({ id: h.id, amount: num(h.amount), onHand: num(h.onHand), diff: Math.round((num(h.onHand) - num(h.amount)) * 100) / 100, comment: h.comment, at: iso(h.createdAt) })),
  };
}

// Всё на день: маршрут (текущая доставка первой), предстоящие, замены, касса
export async function deliveriesView(ctx: CourierAuth, t: T) {
  const serverTime = new Date();
  const { route, later } = await courierRoute(ctx.supplier.id, ctx.user.id);
  const [today, upcoming, replacements, cash] = await Promise.all([
    loadDeliveries(route.map((o) => o.id)).then((rows) => Promise.all(rows.map((o) => deliveryDto(o, t)))),
    loadDeliveries(later.map((o) => o.id)).then((rows) => Promise.all(rows.map((o) => deliveryDto(o, t)))),
    replacementsView(ctx, t),
    cashView(ctx),
  ]);
  return {
    serverTime: iso(serverTime)!,
    supplier: { id: ctx.supplier.id, name: ctx.supplier.displayName, phone: ctx.supplier.phone },
    // Порядок объезда; manualOrder — доставщик расставил точки сам
    today,
    manualOrder: route.some((o) => o.routeOrder !== null),
    routeUrl: route.length > 1 ? yandexRouteUrl(route) : null,
    later: upcoming,
    replacements,
    cash: { handsOver: cash.handsOver, onHand: cash.onHand, today: cash.today, todayOrders: cash.todayOrders },
  };
}

export async function deliveryView(ctx: CourierAuth, orderId: string, t: T) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: withUnits });
  if (!order || order.courierId !== ctx.user.id || order.supplierId !== ctx.supplier.id || order.status === "DRAFT") throw new ApiError(404, "not_found", "Заказ не найден");
  return deliveryDto(order, t);
}

export const HISTORY_PAGE_MAX = 100;

export async function historyView(ctx: CourierAuth, opts: { cursor?: string; limit: number }, t: T) {
  const rows = await db.order.findMany({
    where: { supplierId: ctx.supplier.id, courierId: ctx.user.id, status: { in: CLOSED } },
    include: { shop: true },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
  });
  const page = rows.slice(0, opts.limit);
  return {
    deliveries: page.map((o) => ({
      id: o.id,
      number: o.number,
      status: o.status,
      statusText: t(ORDER_STATUS_LABEL[o.status]),
      shopName: o.shop.name,
      deliveryAddress: o.deliveryAddress,
      total: num(o.total),
      receivedAmount: numOrNull(o.receivedAmount),
      receivedMethod: o.receivedMethod,
      completedAt: iso(o.completedAt),
      updatedAt: iso(o.updatedAt),
    })),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
  };
}
