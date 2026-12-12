import "server-only";
import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { paymentDue, supplierDebtStates } from "@/lib/accounts";
import { fileUrl } from "@/lib/storage-url";
import { orderEvents, suggestedCourier } from "@/lib/orders";
import { delivererWhere } from "@/lib/supplier-roles";
import {
  actorRoleText,
  availableSupplierOrderActions,
  canAssignCourier,
  canEditForced,
  CLOSED,
  forcedState,
  lineTotal,
  ORDER_STATUS_LABEL,
  orderEventText,
  orderStatusFilter,
  RECEIVED,
} from "@/lib/order-core";
import type { SupplierAuth } from "./auth";
import { ApiError } from "./http";

// Данные кабинета поставщика для мобильного API: заказы и всё, что нужно для работы с ними.

const num = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? null : Number(v));
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;

type OrderRow = Prisma.OrderGetPayload<{ include: { shop: true; courier: true; _count: { select: { items: true } } } }>;

// Какие действия доступны поставщику в этом статусе — по ним приложение показывает кнопки
function can(status: OrderStatus, skipAssembly: boolean) {
  const actions = availableSupplierOrderActions(status);
  return {
    accept: actions.includes("accept"),
    reject: actions.includes("reject"),
    assemble: actions.includes("assemble"),
    // «Готов» одним шагом из «Принят» (сборка проходит тем же действием)
    ready: status === "ACCEPTED" || status === "ASSEMBLING",
    cancel: actions.includes("cancel"),
    assignCourier: canAssignCourier(status),
    editForced: canEditForced(status),
    decideCancelRequest: status === "NEEDS_CONFIRMATION",
    resolveProblem: status === "DELIVERY_PROBLEM",
    skipAssembly,
  };
}

function orderSummary(o: OrderRow, t: T, skipAssembly: boolean) {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    statusText: t(ORDER_STATUS_LABEL[o.status]),
    closed: CLOSED.includes(o.status),
    shop: { id: o.shopId, name: o.shop.name, status: o.shop.status, address: o.shop.address, phone: o.shop.phone },
    courier: o.courier ? { id: o.courier.id, name: o.courier.fullName, phone: o.courier.phone } : null,
    total: num(o.total),
    itemsCount: o._count.items,
    paymentMethod: o.paymentMethod,
    // Комментарий магазина к заказу — виден и в списке, как на сайте
    comment: o.comment,
    deliveryDate: day(o.deliveryDate),
    placedAt: iso(o.placedAt),
    updatedAt: iso(o.updatedAt),
    can: can(o.status, skipAssembly),
  };
}

export const ORDERS_PAGE_MAX = 100;

export async function couriersView(ctx: SupplierAuth) {
  const rows = await db.supplierMember.findMany({
    where: { supplierId: ctx.supplier.id, ...delivererWhere },
    include: { user: { include: { _count: { select: { courierOrders: { where: { supplierId: ctx.supplier.id, status: { in: ["ASSIGNED", "IN_TRANSIT"] } } } } } } } },
    orderBy: { createdAt: "asc" },
  });
  // Сам поставщик, если развозит, — первым в списке
  return rows
    .map((c) => ({ id: c.userId, name: c.user.fullName, phone: c.user.phone, role: c.role, activeOrders: c.user._count.courierOrders, me: c.userId === ctx.user.id }))
    .sort((a, b) => Number(b.me) - Number(a.me));
}

// filter: active | closed | all | конкретный статус. since — заказы, изменившиеся с этого момента.
export async function ordersView(ctx: SupplierAuth, opts: { filter: string; q?: string; since?: Date; cursor?: string; limit: number }, t: T) {
  const serverTime = new Date();
  const supplierId = ctx.supplier.id;
  const q = opts.q?.trim() ?? "";
  const n = Number(q.replace(/^№/, ""));
  const where: Prisma.OrderWhereInput = {
    supplierId,
    status: orderStatusFilter(opts.filter),
    ...(opts.since && { updatedAt: { gt: opts.since } }),
    ...(q && { OR: [...(Number.isInteger(n) && n > 0 ? [{ number: n }] : []), { shop: { name: { contains: q, mode: "insensitive" as const } } }] }),
  };
  const [rows, placed, active, couriers] = await Promise.all([
    db.order.findMany({
      where,
      include: { shop: true, courier: true, _count: { select: { items: true } } },
      orderBy: [{ placedAt: "desc" }, { id: "desc" }],
      take: opts.limit + 1,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    }),
    db.order.count({ where: { supplierId, status: "PLACED" } }),
    db.order.count({ where: { supplierId, status: orderStatusFilter("active") } }),
    opts.cursor ? null : couriersView(ctx),
  ]);
  const page = rows.slice(0, opts.limit);
  const open = page.filter((o) => !CLOSED.includes(o.status));
  // Деньги магазина: долг и просрочка, и сколько нужно получить при доставке, если заказ выше кредита
  const [debts, dues] = await Promise.all([
    supplierDebtStates(supplierId, { shopIds: [...new Set(open.map((o) => o.shopId))] }),
    Promise.all(open.map(async (o) => [o.id, await paymentDue(db, { id: o.id, shopId: o.shopId, supplierId, total: num(o.total), placedAt: o.placedAt })] as const)),
  ]);
  const dueById = new Map(dues);
  return {
    serverTime: iso(serverTime)!,
    counts: { placed, active },
    orders: page.map((o) => {
      const debt = debts.get(o.shopId);
      const due = dueById.get(o.id);
      return {
        ...orderSummary(o, t, ctx.supplier.skipAssembly),
        shopDebt: debt ? { balance: debt.balance, overdueAmount: debt.overdueAmount, overdueDays: debt.overdueDays } : null,
        overLimit: due && due.overLimit > 0 ? due.overLimit : 0,
      };
    }),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
    // Доставщики приходят с первой страницей: по ним назначают заказы
    ...(couriers && { couriers }),
  };
}

export async function orderView(ctx: SupplierAuth, orderId: string, t: T) {
  const supplierId = ctx.supplier.id;
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: { shop: true, courier: true, _count: { select: { items: true } }, items: { include: { bonusPromotion: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!order || order.supplierId !== supplierId || order.status === "DRAFT") throw new ApiError(404, "not_found", "Заказ не найден");
  const open = !CLOSED.includes(order.status);
  const assignable = canAssignCourier(order.status) || order.status === "ACCEPTED" || order.status === "ASSEMBLING";
  const [events, due, suggested, account] = await Promise.all([
    orderEvents(order.id),
    open ? paymentDue(db, { id: order.id, shopId: order.shopId, supplierId, total: num(order.total), placedAt: order.placedAt }) : null,
    assignable ? suggestedCourier(supplierId, order.shop.territoryId, order.deliveryDate) : null,
    db.shopAccount.findUnique({ where: { shopId_supplierId: { shopId: order.shopId, supplierId } } }),
  ]);
  const summary = orderSummary(order, t, ctx.supplier.skipAssembly);
  const forced = open ? forcedState(order) : "none";
  // Обязательная продажа не согласована — заказ дальше не идёт, позиции меняются только до отправки запроса
  const held = forced !== "none";
  return {
    ...summary,
    can: {
      ...summary.can,
      accept: summary.can.accept && !held,
      assemble: summary.can.assemble && !held,
      ready: summary.can.ready && !held,
      assignCourier: summary.can.assignCourier && !held,
      editForced: summary.can.editForced && forced !== "pending",
      sendForcedRequest: canEditForced(order.status) && forced === "draft",
      withdrawForcedRequest: forced === "pending",
    },
    // Ставка комиссии платформы на момент оформления, %; null — не начислялась
    commissionRate: numOrNull(order.commissionRate),
    deliveryAddress: order.deliveryAddress,
    deliveryLat: order.deliveryLat,
    deliveryLng: order.deliveryLng,
    contactName: order.contactName,
    contactPhone: order.contactPhone,
    // Доставщик, закреплённый за районом магазина, — его предлагают первым
    suggestedCourierId: suggested,
    acceptedAt: iso(order.acceptedAt),
    assignedAt: iso(order.assignedAt),
    inTransitAt: iso(order.inTransitAt),
    deliveredAt: iso(order.deliveredAt),
    completedAt: iso(order.completedAt),
    cancelledAt: iso(order.cancelledAt),
    cancelledBy: order.cancelledBy,
    cancelReason: order.cancelReason,
    cancelRequestedAt: iso(order.cancelRequestedAt),
    cancelRequestReason: order.cancelRequestReason,
    problemReason: order.problemReason,
    problemNote: order.problemNote,
    problemPhotos: order.problemPhotoPaths.map((p) => fileUrl(p)!),
    // Обязательная продажа: none — нечего подтверждать, draft — позиции добавлены, запрос не отправлен
    // (POST …/forced-request), pending — ждём ответа магазина. Пока не none, заказ дальше не идёт.
    forcedState: forced,
    forcedRequestedAt: iso(order.forcedRequestedAt),
    items: order.items.map((i) => ({
      id: i.id,
      unitId: i.productUnitId,
      // REGULAR — обычная, FORCED — добавлена поставщиком, BONUS — подарок по акции
      kind: i.kind,
      name: i.productName,
      unitLabel: t(i.unitLabel),
      price: num(i.price),
      qty: num(i.qty),
      lineTotal: i.kind === "BONUS" ? 0 : lineTotal(num(i.price), num(i.qty)),
      deliveredQty: numOrNull(i.deliveredQty),
      acceptedQty: numOrNull(i.acceptedQty),
      promotion: i.bonusPromotion?.name ?? null,
      // Для FORCED: магазин согласился (null — ещё нет)
      confirmedAt: iso(i.confirmedAt),
    })),
    // Деньги магазина у этого поставщика и сколько нужно получить при доставке
    payment: {
      balance: num(account?.balance),
      creditAllowed: due?.terms.creditAllowed ?? account?.creditAllowed ?? false,
      creditLimit: due ? due.terms.creditLimit : numOrNull(account?.creditLimit),
      required: due?.required ?? null,
      overLimit: due?.overLimit ?? 0,
      overdueAmount: due?.aging?.overdueAmount ?? 0,
      overdueDays: due?.aging?.overdueDays ?? 0,
    },
    receipt: RECEIVED.includes(order.status)
      ? {
          orderedTotal: numOrNull(order.orderedTotal),
          correctionTotal: num(order.correctionTotal),
          receivedAmount: numOrNull(order.receivedAmount),
          receivedMethod: order.receivedMethod,
          paidToOrder: numOrNull(order.paidToOrder),
          paidToDebt: numOrNull(order.paidToDebt),
          overpaid: numOrNull(order.overpaid),
          orderDebt: numOrNull(order.orderDebt),
          balanceBefore: numOrNull(order.balanceBefore),
          balanceAfter: numOrNull(order.balanceAfter),
        }
      : null,
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      text: t(orderEventText(e)),
      comment: e.comment,
      actor: t(actorRoleText(e.actorRole)),
      userName: e.user?.fullName ?? null,
      at: iso(e.createdAt),
    })),
  };
}

// Заказ этого поставщика (не корзина) — иначе 404
export async function ownOrder(ctx: SupplierAuth, orderId: string) {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { id: true, supplierId: true, status: true, courierId: true, number: true } });
  if (!order || order.supplierId !== ctx.supplier.id || order.status === "DRAFT") throw new ApiError(404, "not_found", "Заказ не найден");
  return order;
}
