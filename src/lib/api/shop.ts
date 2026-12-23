import "server-only";
import { applyDealerPrices, shopDealerMarkups, shopUnitPrice } from "@/lib/dealer-price";
import type { Prisma, Supplier } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { unitName } from "@/lib/catalog";
import { fileUrl } from "@/lib/storage-url";
import { availableSuppliersForShop } from "@/lib/territory";
import { supplierTermsForShop } from "@/lib/supplier-terms";
import { activePromotions, shopVisibleProduct, shopVisibleUnits, supplierForShop } from "@/lib/shop-catalog";
import { orderEvents, previewBonuses } from "@/lib/orders";
import { accountState, paymentDue } from "@/lib/accounts";
import { debtEntries } from "@/lib/delivery";
import {
  actorRoleText,
  allowsFraction,
  CLOSED,
  forcedState,
  isoWeekday,
  tashkentDay,
  lineTotal,
  ORDER_CHANGED,
  ORDER_STATUS_LABEL,
  orderEventText,
  orderStatusFilter,
  RECEIVED,
  shopCanCancel,
  shopCanRequestCancel,
} from "@/lib/order-core";
import type { ShopAuth } from "./auth";
import { ApiError } from "./http";

// Данные магазина для мобильного API. Деньги и количества — числа (сум, до 2 и 3 знаков),
// даты — ISO 8601 в UTC, фото — пути от корня сайта (/files/…).

const num = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? null : Number(v));
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const photos = (paths: string[]) => paths.map((p) => fileUrl(p)!);

export function shopNotBlocked(ctx: ShopAuth) {
  if (ctx.shop.isBlocked) throw new ApiError(403, "shop_blocked", "Магазин заблокирован, заказы недоступны");
}

export async function requireSupplierForShop(ctx: ShopAuth, supplierId: string) {
  const supplier = await supplierForShop(ctx.shop.territoryId, supplierId);
  if (!supplier) throw new ApiError(404, "not_found", "Поставщик не найден");
  return supplier;
}

// ───────────── Поставщики ─────────────

async function supplierDto(s: Supplier, shopTerritoryId: string) {
  const terms = await supplierTermsForShop(db, s.id, shopTerritoryId);
  return {
    id: s.id,
    name: s.displayName,
    description: s.description,
    logo: fileUrl(s.logoPath),
    phone: s.phone,
    ordersDisabled: s.ordersDisabled,
    // Минимальная сумма заказа в район магазина (null — без минимума) и название лимита поставщика
    minOrderTotal: terms.minOrderTotal,
    minOrderLimitName: terms.minOrderLimitName,
    // Если поставщик ограничил дни доставки или час приёма — дату выбирают из этого списка
    deliveryDates: terms.restrictsDates ? terms.dates().map((d) => day(d)!) : null,
    // Дни доставки в район магазина: 1 — понедельник … 7 — воскресенье; пусто — каждый день
    deliveryWeekdays: terms.weekdays,
    // Заказы до этого часа (по Ташкенту) — доставка на следующий день; null — без ограничения
    orderCutoffHour: terms.cutoffHour,
    // Ближайшая дата, на которую можно заказать (YYYY-MM-DD)
    nextDeliveryDate: day(terms.dates()[0]),
    updatedAt: iso(s.updatedAt),
  };
}

export async function suppliersView(ctx: ShopAuth) {
  if (ctx.shop.isBlocked) return [];
  const suppliers = await availableSuppliersForShop(ctx.shop.territoryId);
  return Promise.all(suppliers.map((s) => supplierDto(s, ctx.shop.territoryId)));
}

// «Дни доставки»: неделя вперёд с сегодняшнего дня и поставщики по дням
export async function deliveryDaysView(ctx: ShopAuth) {
  if (ctx.shop.isBlocked) return { days: [], suppliers: [] };
  const suppliers = await availableSuppliersForShop(ctx.shop.territoryId);
  const now = new Date();
  const rows = await Promise.all(
    suppliers.map(async (s) => {
      const terms = await supplierTermsForShop(db, s.id, ctx.shop.territoryId);
      return { s, terms, dates: terms.dates(now).map((d) => day(d)!) };
    }),
  );
  return {
    days: Array.from({ length: 7 }, (_, i) => {
      const date = tashkentDay(now, i);
      const wd = isoWeekday(date);
      return {
        date: day(date),
        weekday: wd,
        suppliers: rows
          .filter((r) => r.terms.weekdays.length === 0 || r.terms.weekdays.includes(wd))
          // canOrder: на эту дату ещё можно оформить заказ (с учётом часа приёма)
          .map((r) => ({ id: r.s.id, name: r.s.displayName, logo: fileUrl(r.s.logoPath), canOrder: r.dates.includes(day(date)!) })),
      };
    }),
    suppliers: rows.map((r) => ({
      id: r.s.id,
      name: r.s.displayName,
      logo: fileUrl(r.s.logoPath),
      // 1 — понедельник … 7 — воскресенье; пусто — каждый день
      deliveryWeekdays: r.terms.weekdays,
      orderCutoffHour: r.terms.cutoffHour,
      nextDeliveryDate: r.dates[0] ?? null,
      // Минимальная сумма заказа в район магазина; null — без минимума
      minOrderTotal: r.terms.minOrderTotal,
    })),
  };
}

// ───────────── Каталог ─────────────

type CatalogUnit = Prisma.ProductUnitGetPayload<object>;
type CatalogProduct = Prisma.ProductGetPayload<{ include: { units: true } }>;

function unitDto(u: CatalogUnit, t: T) {
  return {
    id: u.id,
    label: t(unitName(u)),
    kind: u.kind,
    price: num(u.price),
    available: Math.max(0, num(u.physicalQty) - num(u.reservedQty)),
    minOrderQty: num(u.minOrderQty),
    // Дробное количество (кг, литры) или только целое
    fraction: allowsFraction(u.kind),
    // «коробка = N базовых единиц»: остаток общий с базовой единицей
    baseUnitId: u.baseUnitId,
    baseQty: numOrNull(u.baseQty),
  };
}

function productDto(p: CatalogProduct, t: T) {
  const updatedAt = p.units.reduce((m, u) => (u.updatedAt > m ? u.updatedAt : m), p.updatedAt);
  return {
    id: p.id,
    supplierId: p.supplierId,
    categoryId: p.categoryId,
    name: p.name,
    brand: p.brand,
    description: p.description,
    sku: p.sku,
    weightKg: numOrNull(p.weightKg),
    attributes: Array.isArray(p.attributes) ? (p.attributes as { name: string; value: string }[]) : [],
    photos: photos(p.photoPaths),
    allowReplacement: p.allowReplacement,
    createdAt: iso(p.createdAt),
    updatedAt: iso(updatedAt),
    units: p.units.map((u) => unitDto(u, t)),
  };
}

export const CATALOG_PAGE_MAX = 500;

// Каталог поставщика страницами (по id). since — только товары, у которых с этого момента
// менялись описание, цена или остаток; вместе с ним приходит visibleIds — полный список
// товаров, которые сейчас продаются (чего в нём нет, приложение удаляет у себя).
export async function catalogView(
  ctx: ShopAuth,
  supplier: Supplier,
  opts: { since?: Date; cursor?: string; limit: number; q?: string; categoryId?: string },
  t: T,
) {
  const serverTime = new Date();
  const visible = shopVisibleProduct(supplier.id);
  const where: Prisma.ProductWhereInput = {
    AND: [
      visible,
      ...(opts.since ? [{ OR: [{ updatedAt: { gt: opts.since } }, { units: { some: { updatedAt: { gt: opts.since } } } }] }] : []),
      ...(opts.categoryId ? [{ categoryId: opts.categoryId }] : []),
      ...(opts.q ? [{ OR: [{ name: { contains: opts.q, mode: "insensitive" as const } }, { brand: { contains: opts.q, mode: "insensitive" as const } }] }] : []),
    ],
  };
  const rows = await db.product.findMany({
    where,
    include: { units: shopVisibleUnits },
    orderBy: { id: "asc" },
    take: opts.limit + 1,
    ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
  });
  const page = applyDealerPrices(rows.slice(0, opts.limit), await shopDealerMarkups(ctx.shop.id, [supplier.id]));
  const result = {
    serverTime: iso(serverTime)!,
    products: page.map((p) => productDto(p, t)),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
  };
  // Справочные данные — только с первой страницей
  if (opts.cursor) return result;
  const [categories, promos, favorites, visibleIds] = await Promise.all([
    db.category.findMany({
      where: { supplierId: supplier.id, isArchived: false, products: { some: visible } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, sortOrder: true },
    }),
    activePromotions(supplier.id, serverTime),
    db.favoriteProduct.findMany({ where: { shopId: ctx.shop.id, product: { supplierId: supplier.id } }, select: { productId: true } }),
    opts.since ? db.product.findMany({ where: visible, select: { id: true }, orderBy: { id: "asc" } }) : null,
  ]);
  const giftUnits = await db.productUnit.findMany({
    where: { id: { in: [...promos.values()].map((p) => p.giftUnitId) } },
    include: { product: { select: { name: true } } },
  });
  const gift = new Map(giftUnits.map((u) => [u.id, u]));
  return {
    ...result,
    supplier: await supplierDto(supplier, ctx.shop.territoryId),
    categories,
    // Акции «купи N — получи подарок» по единице товара
    promotions: [...promos.values()].map((p) => ({
      id: p.id,
      name: p.name,
      triggerUnitId: p.triggerUnitId,
      triggerQty: num(p.triggerQty),
      giftUnitId: p.giftUnitId,
      giftQty: num(p.giftQty),
      giftName: gift.get(p.giftUnitId)?.product.name ?? null,
      giftUnitLabel: gift.has(p.giftUnitId) ? t(unitName(gift.get(p.giftUnitId)!)) : null,
      repeatable: p.repeatable,
      endsAt: iso(p.endsAt),
    })),
    favoriteIds: favorites.map((f) => f.productId),
    ...(visibleIds && { visibleIds: visibleIds.map((p) => p.id) }),
  };
}

export async function productView(ctx: ShopAuth, productId: string, t: T) {
  const p = await db.product.findUnique({ where: { id: productId }, include: { units: shopVisibleUnits } });
  if (!p || !(await supplierForShop(ctx.shop.territoryId, p.supplierId))) return null;
  const visible = await db.product.count({ where: { id: productId, ...shopVisibleProduct(p.supplierId) } });
  if (visible) applyDealerPrices([p], await shopDealerMarkups(ctx.shop.id, [p.supplierId]));
  return visible ? productDto(p, t) : null;
}

// ───────────── Корзина ─────────────

// Корзины магазина (по одной на поставщика) в актуальном виде: текущие цены и остатки,
// подарки по акциям, минимальная сумма и сколько придётся оплатить при получении.
export async function cartView(ctx: ShopAuth, t: T, onlySupplierId?: string) {
  const [carts, available] = await Promise.all([
    db.order.findMany({
      where: { shopId: ctx.shop.id, status: "DRAFT", items: { some: {} }, ...(onlySupplierId && { supplierId: onlySupplierId }) },
      include: { supplier: true, items: { include: { productUnit: { include: { product: true } } }, orderBy: { createdAt: "asc" } } },
      orderBy: { updatedAt: "desc" },
    }),
    availableSuppliersForShop(ctx.shop.territoryId),
  ]);
  const reachable = new Set(available.map((s) => s.id));
  // В районе дилера текущая цена — цена дилера
  const markups = await shopDealerMarkups(ctx.shop.id, carts.map((c) => c.supplierId));
  for (const c of carts) for (const i of c.items) if (i.productUnit.price !== null) i.productUnit.price = shopUnitPrice(i.productUnit.price, markups.get(c.supplierId));
  return Promise.all(
    carts.map(async (cart) => {
      const items = cart.items.map((i) => {
        const u = i.productUnit;
        const gone = !u.isActive || u.price === null || !!u.product.archivedAt || !u.product.isAvailable;
        const price = gone ? num(i.price) : num(u.price);
        return {
          id: i.id,
          unitId: u.id,
          productId: u.productId,
          name: gone ? i.productName : u.product.name,
          unitLabel: t(gone ? i.unitLabel : unitName(u)),
          photo: fileUrl(u.product.photoPaths[0]),
          qty: num(i.qty),
          price,
          // Цена, с которой товар клали в корзину; при оформлении действует текущая (price)
          addedPrice: num(i.price),
          priceChanged: !gone && !u.price!.equals(i.price),
          lineTotal: lineTotal(price, num(i.qty)),
          available: gone ? 0 : Math.max(0, num(u.physicalQty) - num(u.reservedQty)),
          minOrderQty: num(u.minOrderQty),
          fraction: allowsFraction(u.kind),
          // Товар снят с продажи: при оформлении будет убран из корзины
          unavailable: gone,
        };
      });
      const total = items.reduce((s, i) => s + i.lineTotal, 0);
      const supplierAvailable = reachable.has(cart.supplierId);
      const [bonuses, terms, due] = await Promise.all([
        previewBonuses(cart.supplierId, cart.items),
        supplierTermsForShop(db, cart.supplierId, ctx.shop.territoryId),
        // Долг и кредит сотруднику магазина не показываем (М6)
        ctx.isOwner ? paymentDue(db, { shopId: ctx.shop.id, supplierId: cart.supplierId, total }) : null,
      ]);
      const belowMin = terms.minOrderTotal !== null && total < terms.minOrderTotal;
      const overLimitBlocked = !!due && cart.supplier.creditOverLimitBlock && due.overLimit > 0;
      // Почему сейчас нельзя оформить; пусто — можно
      const blockers = [
        ...(ctx.shop.isBlocked ? ["shop_blocked"] : []),
        ...(!supplierAvailable ? ["supplier_unavailable"] : []),
        ...(cart.supplier.ordersDisabled ? ["orders_disabled"] : []),
        ...(belowMin ? ["below_min_total"] : []),
        ...(overLimitBlocked ? ["over_credit_limit"] : []),
        ...(!ctx.isOwner ? ["owner_only"] : []),
      ];
      return {
        supplierId: cart.supplierId,
        supplierName: cart.supplier.displayName,
        supplierLogo: fileUrl(cart.supplier.logoPath),
        updatedAt: iso(cart.updatedAt),
        items,
        total,
        bonuses: bonuses.map((b) => ({ name: b.name, unitLabel: t(b.unitLabel), qty: b.qty, promotion: b.promotion })),
        minOrderTotal: terms.minOrderTotal,
        deliveryDates: terms.restrictsDates ? terms.dates().map((d) => day(d)!) : null,
        payment: due && {
          balance: due.balance,
          creditAllowed: due.terms.creditAllowed,
          creditLimit: due.terms.creditLimit,
          // Сколько нужно оплатить при получении, чтобы уложиться в кредит
          required: due.required,
          overLimit: due.overLimit,
        },
        blockers,
      };
    }),
  );
}

// Данные для формы оформления по умолчанию: адрес магазина и контакт
export function checkoutDefaults(ctx: ShopAuth) {
  return { deliveryAddress: ctx.shop.address, contactName: ctx.shop.contactName, contactPhone: ctx.shop.phone };
}

// ───────────── Заказы ─────────────

type OrderRow = Prisma.OrderGetPayload<{ include: { supplier: true; _count: { select: { items: true } } } }>;

function orderSummary(o: OrderRow, t: T, mark: "changed" | "updated" | null) {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    statusText: t(ORDER_STATUS_LABEL[o.status]),
    closed: CLOSED.includes(o.status),
    supplierId: o.supplierId,
    supplierName: o.supplier.displayName,
    supplierLogo: fileUrl(o.supplier.logoPath),
    total: num(o.total),
    itemsCount: o._count.items,
    paymentMethod: o.paymentMethod,
    deliveryDate: day(o.deliveryDate),
    placedAt: iso(o.placedAt),
    updatedAt: iso(o.updatedAt),
    // changed — поставщик изменил заказ; updated — есть непрочитанные события
    mark,
  };
}

async function orderMarks(userId: string, orderIds: string[]) {
  const notes = await db.notification.findMany({ where: { userId, readAt: null, entity: "Order", entityId: { in: orderIds } }, select: { entityId: true, type: true } });
  const marks = new Map<string, "changed" | "updated">();
  for (const n of notes) {
    if (n.type === ORDER_CHANGED) marks.set(n.entityId!, "changed");
    else if (!marks.has(n.entityId!)) marks.set(n.entityId!, "updated");
  }
  return marks;
}

export const ORDERS_PAGE_MAX = 100;

// filter: active | closed | all | конкретный статус. since — заказы, изменившиеся с этого момента.
export async function ordersView(ctx: ShopAuth, opts: { filter: string; since?: Date; cursor?: string; limit: number }, t: T) {
  const serverTime = new Date();
  const where: Prisma.OrderWhereInput = {
    shopId: ctx.shop.id,
    status: orderStatusFilter(opts.filter),
    ...(opts.since && { updatedAt: { gt: opts.since } }),
  };
  const [rows, activeCount] = await Promise.all([
    db.order.findMany({
      where,
      include: { supplier: true, _count: { select: { items: true } } },
      orderBy: [{ placedAt: "desc" }, { id: "desc" }],
      take: opts.limit + 1,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    }),
    db.order.count({ where: { shopId: ctx.shop.id, status: orderStatusFilter("active") } }),
  ]);
  const page = rows.slice(0, opts.limit);
  const marks = await orderMarks(ctx.user.id, page.map((o) => o.id));
  return {
    serverTime: iso(serverTime)!,
    activeCount,
    orders: page.map((o) => orderSummary(o, t, marks.get(o.id) ?? null)),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
  };
}

export async function orderView(ctx: ShopAuth, orderId: string, t: T) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: { supplier: true, courier: true, _count: { select: { items: true } }, items: { include: { bonusPromotion: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!order || order.shopId !== ctx.shop.id || order.status === "DRAFT") throw new ApiError(404, "not_found", "Заказ не найден");
  const [events, marks] = await Promise.all([orderEvents(order.id), orderMarks(ctx.user.id, [order.id])]);
  const received = RECEIVED.includes(order.status);
  // Общий долг перед поставщиком сотруднику не показываем (М6)
  const account = ctx.isOwner && received ? await db.shopAccount.findUnique({ where: { shopId_supplierId: { shopId: order.shopId, supplierId: order.supplierId } } }) : null;
  return {
    ...orderSummary(order, t, marks.get(order.id) ?? null),
    comment: order.comment,
    deliveryAddress: order.deliveryAddress,
    contactName: order.contactName,
    contactPhone: order.contactPhone,
    supplierPhone: order.supplier.phone,
    courier: order.courier ? { name: order.courier.fullName, phone: order.courier.phone } : null,
    acceptedAt: iso(order.acceptedAt),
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
    // Обязательная продажа: none — нечего подтверждать, draft — поставщик ещё не отправил запрос,
    // pending — запрос ждёт ответа магазина (POST …/forced, decision accept | reject)
    forcedState: CLOSED.includes(order.status) ? "none" : forcedState(order),
    forcedRequestedAt: iso(order.forcedRequestedAt),
    // Сколько денег магазина у поставщика (переплата, предоплата) — только владельцу
    prepaid: ctx.isOwner ? await shopPrepaid(order.shopId, order.supplierId) : null,
    // Содержимое QR, который магазин показывает доставщику при получении (пока заказ в пути)
    qrPayload: order.status === "IN_TRANSIT" && order.qrToken && !order.qrUsedAt ? `B2B-ORDER:${order.qrToken}` : null,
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
    // Итог приёмки и оплаты — после получения заказа
    receipt: received
      ? {
          orderedTotal: numOrNull(order.orderedTotal),
          correctionTotal: num(order.correctionTotal),
          receivedAmount: numOrNull(order.receivedAmount),
          receivedMethod: order.receivedMethod,
          paidToOrder: numOrNull(order.paidToOrder),
          paidToDebt: numOrNull(order.paidToDebt),
          overpaid: numOrNull(order.overpaid),
          orderDebt: numOrNull(order.orderDebt),
          ...(ctx.isOwner && { balanceBefore: numOrNull(order.balanceBefore), balanceAfter: numOrNull(order.balanceAfter), balanceNow: numOrNull(account?.balance) }),
        }
      : null,
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      text: t(orderEventText(e)),
      comment: e.comment,
      actor: t(actorRoleText(e.actorRole)),
      at: iso(e.createdAt),
    })),
    can: {
      cancel: ctx.isOwner && shopCanCancel(order.status),
      requestCancel: ctx.isOwner && shopCanRequestCancel(order.status),
      repeat: true,
      forcedDecision: ctx.isOwner && !CLOSED.includes(order.status) && forcedState(order) === "pending",
    },
  };
}

// Деньги магазина у поставщика: >0 — сколько; 0 — нет (долг или ровно)
export async function shopPrepaid(shopId: string, supplierId: string) {
  const a = await db.shopAccount.findUnique({ where: { shopId_supplierId: { shopId, supplierId } }, select: { balance: true } });
  return a ? Math.max(0, -num(a.balance)) : 0;
}

// ───────────── Долги ─────────────

// Счёт магазина у каждого поставщика: баланс (>0 — долг, <0 — переплата), кредит, срок и операции
export async function debtsView(ctx: ShopAuth, entriesPerAccount: number) {
  const accounts = await db.shopAccount.findMany({ where: { shopId: ctx.shop.id }, include: { supplier: true }, orderBy: { balance: "desc" } });
  const rows = await Promise.all(
    accounts.map(async (a) => {
      const [state, entries] = await Promise.all([accountState(db, ctx.shop.id, a.supplierId), debtEntries(a.id, entriesPerAccount)]);
      return {
        supplierId: a.supplierId,
        supplierName: a.supplier.displayName,
        supplierLogo: fileUrl(a.supplier.logoPath),
        balance: num(a.balance),
        creditAllowed: a.creditAllowed,
        creditLimit: a.creditAllowed ? numOrNull(a.creditLimit) : null,
        paymentTermDays: a.paymentTermDays,
        dueDate: iso(state.aging?.dueDate),
        overdueAmount: state.aging?.overdueAmount ?? 0,
        overdueDays: state.aging?.overdueDays ?? 0,
        updatedAt: iso(a.updatedAt),
        entries: entries.map((e) => ({
          id: e.id,
          // ORDER_CHARGE — заказ, ORDER_PAYMENT — оплата заказа, DEBT_PAYMENT — погашение, CORRECTION — корректировка
          type: e.type,
          amount: num(e.amount),
          balanceAfter: num(e.balanceAfter),
          paymentMethod: e.paymentMethod,
          comment: e.comment,
          orderId: e.order?.id ?? null,
          orderNumber: e.order?.number ?? null,
          occurredAt: iso(e.occurredAt),
        })),
      };
    }),
  );
  return { totalDebt: rows.reduce((s, r) => s + Math.max(0, r.balance), 0), accounts: rows };
}
