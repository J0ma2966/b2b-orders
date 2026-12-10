import "server-only";
import { scheduleView } from "@/lib/delivery-schedule";
import type { Prisma, Supplier } from "@/generated/prisma/client";
import type { ReplacementStatus, ReturnedStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { fileUrl } from "@/lib/storage-url";
import { supplierDebtStates } from "@/lib/accounts";
import type { AuditChange } from "@/lib/audit";
import { supplierCommissionDebt, INVOICE_STATUS_LABEL } from "@/lib/commission-invoices";
import { orderValue } from "@/lib/finance-core";
import { DELIVERY_ACTIVE, lineTotal, ORDER_STATUS_LABEL, RECEIVED, tashkentDay } from "@/lib/order-core";
import { defaultCommissionRate } from "@/lib/orders";
import { REPLACEMENT_STATUS_LABEL, RETURNED_FINAL, RETURNED_STATUS_LABEL } from "@/lib/replacement-core";
import { delivererWhere } from "@/lib/supplier-roles";
import { loadTerritoryMap } from "@/lib/territory";
import { territoryLabel } from "@/lib/territory-core";
import type { SupplierAuth } from "./auth";
import { ApiError } from "./http";

// Остальные разделы кабинета поставщика для мобильного API: замены, возвращённые товары,
// комиссия платформы, профиль компании, территория доставки, карта, журнал действий.
// Те же данные и правила, что на страницах сайта /supplier/...

const num = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? null : Number(v));
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const files = (paths: string[]) => paths.map((p) => fileUrl(p)!);

// ───────────── Замены ─────────────

const replacementInclude = {
  shop: { select: { id: true, name: true, phone: true, address: true } },
  order: { select: { number: true } },
  courier: { select: { id: true, fullName: true } },
  newOrder: { select: { id: true, number: true } },
} as const;
type ReplacementRow = Prisma.ReplacementGetPayload<{ include: typeof replacementInclude }>;

function replacementDto(r: ReplacementRow, t: T) {
  return {
    id: r.id,
    number: r.number,
    // NEW — ждёт решения, APPROVED — согласована, REJECTED — отклонена, ASSIGNED — передана доставщику,
    // DONE — выполнена, CREDITED — зачтена в баланс, CANCELLED — отменена магазином
    status: r.status,
    statusText: t(REPLACEMENT_STATUS_LABEL[r.status]),
    shopId: r.shopId,
    shopName: r.shop.name,
    shopPhone: r.shop.phone,
    orderId: r.orderId,
    orderNumber: r.order.number,
    productName: r.productName,
    unitLabel: t(r.unitLabel),
    qty: Number(r.qty),
    reason: r.reason,
    reasonText: t(r.reason),
    comment: r.comment,
    photos: files(r.photoPaths),
    videos: files(r.videoPaths),
    decisionComment: r.decisionComment,
    courier: r.courier ? { id: r.courier.id, name: r.courier.fullName } : null,
    newOrder: r.newOrder ? { id: r.newOrder.id, number: r.newOrder.number } : null,
    creditedAmount: numOrNull(r.creditedAmount),
    // Что можно сделать сейчас
    canDecide: r.status === "NEW",
    canAssign: r.status === "APPROVED" || r.status === "ASSIGNED",
    canCredit: ["NEW", "APPROVED", "ASSIGNED"].includes(r.status),
    createdAt: iso(r.createdAt),
    decidedAt: iso(r.decidedAt),
    assignedAt: iso(r.assignedAt),
    completedAt: iso(r.completedAt),
    updatedAt: iso(r.updatedAt),
  };
}

export const SUPPLIER_LIST_MAX = 100;

// Заявки магазинов на замену, новые сверху. status, q — как фильтр на сайте;
// since — изменившиеся с прошлой синхронизации.
export async function supplierReplacementsView(ctx: SupplierAuth, opts: { status?: string; q?: string; since?: Date; cursor?: string; limit: number }, t: T) {
  const serverTime = new Date();
  const status = opts.status && opts.status in REPLACEMENT_STATUS_LABEL ? (opts.status as ReplacementStatus) : undefined;
  const q = opts.q?.trim();
  const where: Prisma.ReplacementWhereInput = {
    supplierId: ctx.supplier.id,
    ...(status && { status }),
    ...(opts.since && { updatedAt: { gt: opts.since } }),
    ...(q && { OR: [{ productName: { contains: q, mode: "insensitive" } }, { shop: { name: { contains: q, mode: "insensitive" } } }] }),
  };
  const [rows, counts] = await Promise.all([
    db.replacement.findMany({
      where,
      include: replacementInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: opts.limit + 1,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    }),
    db.replacement.groupBy({ by: ["status"], where: { supplierId: ctx.supplier.id }, _count: true }),
  ]);
  const page = rows.slice(0, opts.limit);
  return {
    serverTime: serverTime.toISOString(),
    // Сколько заявок в каждом статусе (для вкладок и значка «ждут решения»)
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    replacements: page.map((r) => replacementDto(r, t)),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
  };
}

// Карточка замены: свободный остаток, сумма для зачёта, кому можно поручить
export async function supplierReplacementView(ctx: SupplierAuth, id: string, t: T) {
  const r = await db.replacement.findUnique({ where: { id }, include: { ...replacementInclude, orderItem: { select: { price: true } }, productUnit: { select: { physicalQty: true, reservedQty: true } } } });
  if (!r || r.supplierId !== ctx.supplier.id) throw new ApiError(404, "not_found", "Заявка не найдена");
  const [couriers, orders] = await Promise.all([
    db.supplierMember.findMany({ where: { supplierId: ctx.supplier.id, ...delivererWhere }, include: { user: { select: { fullName: true } } }, orderBy: { createdAt: "asc" } }),
    db.order.findMany({ where: { supplierId: ctx.supplier.id, shopId: r.shopId, status: { in: ["PLACED", "ACCEPTED", "ASSEMBLING", "READY", "ASSIGNED"] } }, orderBy: { placedAt: "desc" } }),
  ]);
  return {
    ...replacementDto(r, t),
    // Свободно на складе сейчас: при согласовании столько товара резервируется
    availableQty: Number(r.productUnit.physicalQty) - Number(r.productUnit.reservedQty),
    // Сколько уменьшится долг магазина, если зачесть в баланс
    creditAmount: lineTotal(Number(r.orderItem.price), Number(r.qty)),
    couriers: couriers.map((c) => ({ id: c.userId, name: c.user.fullName })),
    // Незакрытые заказы этого магазина: замену можно отвезти вместе с ними
    orders: orders.map((o) => ({ id: o.id, number: o.number, status: o.status, statusText: t(ORDER_STATUS_LABEL[o.status]) })),
  };
}

// ───────────── Возвращённые товары ─────────────

const returnedInclude = { shop: { select: { name: true } }, order: { select: { number: true } }, replacement: { select: { id: true, number: true } } } as const;
type ReturnedRow = Prisma.ReturnedItemGetPayload<{ include: typeof returnedInclude }>;

function returnedDto(r: ReturnedRow, couriers: Map<string, string>, t: T) {
  return {
    id: r.id,
    // PENDING_CHECK, CHECKED, USABLE, DEFECTIVE — промежуточные; WRITTEN_OFF, DISPOSED, BACK_TO_STOCK — окончательные
    status: r.status,
    statusText: t(RETURNED_STATUS_LABEL[r.status]),
    isFinal: RETURNED_FINAL.includes(r.status),
    productName: r.productName,
    productUnitId: r.productUnitId,
    unitLabel: t(r.unitLabel),
    qty: Number(r.qty),
    reason: r.reason,
    reasonText: t(r.reason),
    comment: r.comment,
    shopId: r.shopId,
    shopName: r.shop.name,
    orderId: r.orderId,
    orderNumber: r.order.number,
    replacement: r.replacement ? { id: r.replacement.id, number: r.replacement.number } : null,
    courierName: r.courierId ? (couriers.get(r.courierId) ?? null) : null,
    photos: files(r.photoPaths),
    videos: files(r.videoPaths),
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
  };
}

export async function returnedView(ctx: SupplierAuth, opts: { status?: string; since?: Date; cursor?: string; limit: number }, t: T) {
  const serverTime = new Date();
  const status = opts.status && opts.status in RETURNED_STATUS_LABEL ? (opts.status as ReturnedStatus) : undefined;
  const [rows, counts] = await Promise.all([
    db.returnedItem.findMany({
      where: { supplierId: ctx.supplier.id, ...(status && { status }), ...(opts.since && { updatedAt: { gt: opts.since } }) },
      include: returnedInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: opts.limit + 1,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    }),
    db.returnedItem.groupBy({ by: ["status"], where: { supplierId: ctx.supplier.id }, _count: true }),
  ]);
  const page = rows.slice(0, opts.limit);
  const couriers = new Map(
    (await db.user.findMany({ where: { id: { in: page.map((r) => r.courierId).filter((x): x is string => !!x) } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]),
  );
  return {
    serverTime: serverTime.toISOString(),
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    // Статусы, которые можно выбрать (BACK_TO_STOCK возвращает товар в остаток)
    statuses: (Object.keys(RETURNED_STATUS_LABEL) as ReturnedStatus[]).map((value) => ({ value, label: t(RETURNED_STATUS_LABEL[value]), final: RETURNED_FINAL.includes(value) })),
    items: page.map((r) => returnedDto(r, couriers, t)),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
  };
}

export async function returnedItemView(ctx: SupplierAuth, id: string, t: T) {
  const r = await db.returnedItem.findUnique({ where: { id }, include: returnedInclude });
  if (!r || r.supplierId !== ctx.supplier.id) throw new ApiError(404, "not_found", "Товар не найден");
  const courier = r.courierId ? await db.user.findUnique({ where: { id: r.courierId }, select: { fullName: true } }) : null;
  return returnedDto(r, new Map(courier && r.courierId ? [[r.courierId, courier.fullName]] : []), t);
}

// ───────────── Комиссия платформы ─────────────

const OFFSET = 5 * 3_600_000;

// Счета платформы на комиссию и начисление за текущий месяц (счёт за него придёт 1-го числа)
export async function commissionView(ctx: SupplierAuth, t: T) {
  const s = ctx.supplier;
  const today = tashkentDay(new Date());
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const [rows, debt, orders, platformRate] = await Promise.all([
    db.commissionInvoice.findMany({ where: { supplierId: s.id }, orderBy: { period: "desc" }, take: 60 }),
    supplierCommissionDebt(s.id),
    db.order.findMany({
      where: { supplierId: s.id, status: { in: RECEIVED }, completedAt: { gte: new Date(monthStart.getTime() - OFFSET) } },
      select: { total: true, correctionTotal: true, commissionRate: true },
    }),
    defaultCommissionRate(),
  ]);
  let turnover = 0;
  let accrued = 0;
  for (const o of orders) {
    const value = orderValue(num(o.total), num(o.correctionTotal));
    turnover += value;
    accrued += (value * num(o.commissionRate)) / 100;
  }
  const now = new Date();
  return {
    // Ставка для новых заказов, %; individual — своя ставка поставщика, иначе стандартная платформы
    rate: s.commissionRate !== null ? Number(s.commissionRate) : platformRate,
    individualRate: s.commissionRate !== null,
    // Сумма неоплаченных счетов
    toPay: debt,
    overdue: rows.filter((r) => r.status === "ISSUED" && r.dueDate < now).reduce((a, r) => a + num(r.amount), 0),
    // Начислено за текущий месяц по полученным заказам (ещё не выставлено)
    currentMonth: {
      period: monthStart.toISOString().slice(0, 10),
      orders: orders.length,
      turnover: Math.round(turnover * 100) / 100,
      amount: Math.round(accrued * 100) / 100,
    },
    invoices: rows.map((r) => ({
      id: r.id,
      number: r.number,
      // Первый день месяца, за который выставлен счёт
      period: r.period.toISOString().slice(0, 10),
      orders: r.orders,
      turnover: num(r.turnover),
      amount: num(r.amount),
      dueDate: r.dueDate.toISOString().slice(0, 10),
      // ISSUED — выставлен, PAID — оплачен, CANCELLED — аннулирован
      status: r.status,
      statusText: t(INVOICE_STATUS_LABEL[r.status]),
      isOverdue: r.status === "ISSUED" && r.dueDate < now,
      paidAt: iso(r.paidAt),
      comment: r.comment,
    })),
  };
}

// ───────────── Профиль компании ─────────────

export async function profileView(ctx: SupplierAuth, supplier: Supplier, t: T) {
  const s = supplier;
  const byId = await loadTerritoryMap();
  return {
    id: s.id,
    status: s.status,
    // ИНН меняет только администратор платформы
    inn: s.inn,
    legalName: s.legalName,
    displayName: s.displayName,
    legalAddress: s.legalAddress,
    phone: s.phone,
    extraPhones: s.extraPhones,
    email: s.email,
    website: s.website,
    contactPerson: s.contactPerson,
    description: s.description,
    logo: fileUrl(s.logoPath),
    officeTerritoryId: s.officeTerritoryId,
    officeTerritoryLabel: s.officeTerritoryId ? territoryLabel(s.officeTerritoryId, byId, t) : null,
    officeAddress: s.officeAddress,
    officeLat: s.officeLat,
    officeLng: s.officeLng,
    // Условия заказа
    terms: {
      // Минимальная сумма заказа — по районам: лимиты поставщика (подробно — GET /supplier/min-order)
      minOrderLimits: (await db.minOrderLimit.findMany({ where: { supplierId: s.id }, orderBy: { amount: "asc" }, include: { _count: { select: { territories: true } } } })).map((l) => ({
        id: l.id,
        name: l.name,
        amount: Number(l.amount),
        territoryCount: l._count.territories,
      })),
      // Приём заказов до этого часа (доставка со следующего дня); null — можно на сегодня
      orderCutoffHour: s.orderCutoffHour,
      // true — не принимать заказы сверх кредитного лимита, false — только пометка
      creditOverLimitBlock: s.creditOverLimitBlock,
      // true — принятый заказ сразу готов к доставке (без сборки)
      skipAssembly: s.skipAssembly,
    },
    // Доставка: развозит ли этот пользователь сам и сколько в команде тех, кто развозит.
    // Включается PUT /supplier/team/{memberId} { delivers }.
    delivery: {
      memberId: ctx.membership.id,
      selfDelivery: ctx.membership.delivers,
      deliverers: await db.supplierMember.count({ where: { supplierId: s.id, ...delivererWhere } }),
    },
    updatedAt: s.updatedAt.toISOString(),
  };
}

// ───────────── Территория доставки ─────────────

export async function territoryView(ctx: SupplierAuth, t: T) {
  const supplierId = ctx.supplier.id;
  const [selected, byId, shopsCovered, couriers] = await Promise.all([
    db.supplierTerritory.findMany({ where: { supplierId } }),
    loadTerritoryMap(),
    db.shop.count({
      where: {
        isBlocked: false,
        OR: [
          { territory: { supplierTerritories: { some: { supplierId } } } },
          { territory: { parent: { supplierTerritories: { some: { supplierId } } } } },
        ],
      },
    }),
    db.supplierMember.findMany({ where: { supplierId, ...delivererWhere }, include: { user: { select: { fullName: true } } }, orderBy: { createdAt: "asc" } }),
  ]);
  const names = new Map(couriers.map((c) => [c.userId, c.user.fullName]));
  return {
    // Магазинов на выбранной территории
    shopsCovered,
    territories: selected
      .map((s) => ({
        territoryId: s.territoryId,
        name: t(byId.get(s.territoryId)?.name ?? ""),
        label: territoryLabel(s.territoryId, byId, t),
        // 1 — понедельник … 7 — воскресенье; пусто — каждый день
        weekdays: s.deliveryWeekdays,
        // Лимит минимальной суммы заказа, в который входит район (null — без минимума)
        minOrderLimitId: s.minOrderLimitId,
        courierId: s.courierId,
        courierName: s.courierId ? (names.get(s.courierId) ?? null) : null,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    // Кого можно закрепить за территорией
    couriers: couriers.map((c) => ({ id: c.userId, name: c.user.fullName })),
    // Расписание (шаги 2–3): у каждого доставщика района — свои дни; один день района — у одного доставщика.
    // Пустые weekdays — район закреплён, дни не отмечены. Меняется PUT /supplier/territory/split и /schedule.
    schedule: (await scheduleView(supplierId)).assignments,
    // Приём заказов до этого часа (Ташкент); null — можно на сегодня
    orderCutoffHour: (await db.supplier.findUniqueOrThrow({ where: { id: supplierId }, select: { orderCutoffHour: true } })).orderCutoffHour,
  };
}

// ───────────── Карта ─────────────

export async function mapView(ctx: SupplierAuth, t: T) {
  const s = ctx.supplier;
  const [shops, states, deliveries, territories, byId] = await Promise.all([
    db.shop.findMany({
      where: { OR: [{ orders: { some: { supplierId: s.id, status: { not: "DRAFT" } } } }, { accounts: { some: { supplierId: s.id } } }] },
      select: { id: true, name: true, address: true, phone: true, lat: true, lng: true },
      take: 5000,
    }),
    supplierDebtStates(s.id),
    db.order.findMany({
      where: { supplierId: s.id, status: { in: DELIVERY_ACTIVE } },
      include: { shop: { select: { name: true } }, courier: { select: { id: true, fullName: true } } },
      orderBy: { placedAt: "asc" },
    }),
    db.supplierTerritory.findMany({ where: { supplierId: s.id } }),
    loadTerritoryMap(),
  ]);
  return {
    office: s.officeLat && s.officeLng ? { lat: s.officeLat, lng: s.officeLng, address: s.officeAddress } : null,
    shops: shops.map((sh) => {
      const st = states.get(sh.id);
      return {
        id: sh.id,
        name: sh.name,
        address: sh.address,
        phone: sh.phone,
        lat: sh.lat,
        lng: sh.lng,
        // >0 — долг магазина, <0 — переплата
        balance: st?.balance ?? 0,
        // overdue — долг просрочен, due — долг в срок, prepay — переплата, none — нет долга
        tone: st?.tone ?? "none",
      };
    }),
    // Заказы в пути и у доставщиков. lat/lng — точка доставки (может отсутствовать)
    deliveries: deliveries.map((o) => ({
      id: o.id,
      number: o.number,
      status: o.status,
      statusText: t(ORDER_STATUS_LABEL[o.status]),
      shopId: o.shopId,
      shopName: o.shop.name,
      address: o.deliveryAddress,
      lat: o.deliveryLat,
      lng: o.deliveryLng,
      courier: o.courier ? { id: o.courier.id, name: o.courier.fullName } : null,
      total: num(o.total),
    })),
    territories: territories.map((x) => ({ territoryId: x.territoryId, label: territoryLabel(x.territoryId, byId, t) })),
  };
}

// ───────────── Журнал действий ─────────────

export const AUDIT_SECTIONS: [string, string][] = [
  ["Supplier", "Профиль"],
  ["SupplierMember", "Сотрудники"],
  ["Product", "Товары"],
  ["ProductUnit", "Цены и единицы"],
  ["BonusPromotion", "Бонусы"],
  ["Order", "Заказы"],
  ["ShopAccount", "Долги и кредит"],
  ["Replacement", "Замены"],
  ["ReturnedItem", "Возвращённые"],
];

// Кто и что менял в компании (только записи своего поставщика), новые сверху, по страницам
export async function auditView(ctx: SupplierAuth, opts: { entity?: string; q?: string; page: number; limit: number }, t: T) {
  const q = opts.q?.trim();
  const where: Prisma.AuditLogWhereInput = {
    supplierId: ctx.supplier.id,
    ...(opts.entity && { entity: opts.entity }),
    ...(q && { OR: [{ entityId: q }, { action: { contains: q } }] }),
  };
  const [total, rows] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (opts.page - 1) * opts.limit, take: opts.limit }),
  ]);
  const userIds = [...new Set(rows.flatMap((r) => [r.actorUserId, r.onBehalfOfUserId]).filter((x): x is string => !!x))];
  const users = new Map((await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } })).map((u) => [u.id, t.person(u.fullName)]));
  const labels = new Map(AUDIT_SECTIONS);
  return {
    page: opts.page,
    limit: opts.limit,
    total,
    pages: Math.max(1, Math.ceil(total / opts.limit)),
    sections: AUDIT_SECTIONS.map(([value, label]) => ({ value, label: t(label) })),
    entries: rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      // null — действие системы
      actorName: r.actorUserId ? (users.get(r.actorUserId) ?? null) : null,
      actorRole: r.actorRole,
      onBehalfOfName: r.onBehalfOfUserId ? (users.get(r.onBehalfOfUserId) ?? null) : null,
      entity: r.entity,
      entityText: t(labels.get(r.entity) ?? r.entity),
      entityId: r.entityId,
      action: r.action,
      comment: r.comment ? t(r.comment) : null,
      changes: ((r.changes as AuditChange[] | null) ?? []).map((c) => ({ field: c.field, old: c.old ?? null, new: c.new ?? null })),
      source: r.source,
    })),
  };
}
