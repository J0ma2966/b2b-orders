import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { accountState, supplierDebtStates } from "@/lib/accounts";
import { courierCash } from "@/lib/cash";
import { unitName } from "@/lib/catalog";
import { debtEntries, supplierServesShop } from "@/lib/delivery";
import { DEBT_TONE_ORDER, debtSummary, type DebtTone } from "@/lib/finance-core";
import { ITEM_KIND_LABEL, lineTotal, ORDER_STATUS_LABEL, RECEIVED } from "@/lib/order-core";
import { parsePeriod, periodRange } from "@/lib/report-core";
import { buildReport } from "@/lib/reports";
import { canManageMember, canSetDelivers, isDeliverer } from "@/lib/supplier-roles";
import type { SupplierAuth } from "./auth";
import { ApiError } from "./http";

// Остальные разделы кабинета поставщика для мобильного API: магазины и долги, касса
// доставщиков, акции, команда, отчёты, накладные.

const num = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? null : Number(v));
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

// ───────────── Магазины и долги ─────────────

const NO_DEBT = { balance: 0, tone: "none" as DebtTone, overdueAmount: 0, overdueDays: 0, dueDate: null as Date | null };

// Магазины поставщика: сначала просроченные, затем долги в срок, переплаты и без долга
export async function shopsView(ctx: SupplierAuth, opts: { q?: string; filter?: string }) {
  const supplierId = ctx.supplier.id;
  const q = opts.q?.trim();
  const [shops, states] = await Promise.all([
    db.shop.findMany({
      where: {
        OR: [{ orders: { some: { supplierId, status: { not: "DRAFT" } } } }, { accounts: { some: { supplierId } } }],
        ...(q && { name: { contains: q, mode: "insensitive" as const } }),
      },
      include: { accounts: { where: { supplierId } }, _count: { select: { orders: { where: { supplierId, status: { in: RECEIVED } } } } } },
      orderBy: { name: "asc" },
      take: 1000,
    }),
    supplierDebtStates(supplierId),
  ]);
  const sum = debtSummary([...states.values()]);
  const rows = shops
    .map((s) => {
      const st = states.get(s.id) ?? NO_DEBT;
      const acc = s.accounts[0];
      return {
        id: s.id,
        name: s.name,
        status: s.status,
        address: s.address,
        phone: s.phone,
        contactName: s.contactName,
        lat: s.lat,
        lng: s.lng,
        completedOrders: s._count.orders,
        // >0 — долг магазина, <0 — переплата
        balance: st.balance,
        // overdue — просрочен, due — долг в срок, prepay — переплата, none — нет долга
        tone: st.tone,
        overdueAmount: st.overdueAmount,
        overdueDays: st.overdueDays,
        dueDate: iso(st.dueDate),
        creditAllowed: acc?.creditAllowed ?? false,
        creditLimit: acc?.creditAllowed ? numOrNull(acc.creditLimit) : null,
        paymentTermDays: acc?.paymentTermDays ?? null,
      };
    })
    .filter((r) => {
      if (opts.filter === "debt") return r.tone === "overdue" || r.tone === "due";
      if (opts.filter === "credit") return r.creditAllowed;
      if (opts.filter && ["overdue", "due", "prepay", "none"].includes(opts.filter)) return r.tone === opts.filter;
      return true;
    })
    .sort((a, b) => DEBT_TONE_ORDER[a.tone] - DEBT_TONE_ORDER[b.tone] || Math.abs(b.balance) - Math.abs(a.balance));
  return { serverTime: new Date().toISOString(), summary: sum, shops: rows };
}

export async function ownShop(ctx: SupplierAuth, shopId: string) {
  if (!(await supplierServesShop(db, ctx.supplier.id, shopId))) throw new ApiError(404, "not_found", "Магазин не найден");
}

// Карточка магазина: счёт, операции по долгу и последние заказы
export async function shopView(ctx: SupplierAuth, shopId: string, entriesTake: number, t: T) {
  await ownShop(ctx, shopId);
  const supplierId = ctx.supplier.id;
  const [shop, account, state, orders] = await Promise.all([
    db.shop.findUniqueOrThrow({ where: { id: shopId } }),
    db.shopAccount.findUnique({ where: { shopId_supplierId: { shopId, supplierId } } }),
    accountState(db, shopId, supplierId),
    db.order.findMany({ where: { shopId, supplierId, status: { not: "DRAFT" } }, orderBy: { placedAt: "desc" }, take: 30 }),
  ]);
  const entries = account ? await debtEntries(account.id, entriesTake) : [];
  return {
    id: shop.id,
    name: shop.name,
    status: shop.status,
    address: shop.address,
    phone: shop.phone,
    phone2: shop.phone2,
    contactName: shop.contactName,
    inn: shop.inn,
    lat: shop.lat,
    lng: shop.lng,
    account: {
      balance: state.balance,
      creditAllowed: account?.creditAllowed ?? false,
      creditLimit: numOrNull(account?.creditLimit),
      paymentTermDays: account?.paymentTermDays ?? null,
      dueDate: iso(state.aging?.dueDate),
      overdueAmount: state.aging?.overdueAmount ?? 0,
      overdueDays: state.aging?.overdueDays ?? 0,
    },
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
      userName: e.user?.fullName ?? null,
      occurredAt: iso(e.occurredAt),
    })),
    orders: orders.map((o) => ({ id: o.id, number: o.number, status: o.status, statusText: t(ORDER_STATUS_LABEL[o.status]), total: num(o.total), orderDebt: numOrNull(o.orderDebt), placedAt: iso(o.placedAt), completedAt: iso(o.completedAt) })),
  };
}

// ───────────── Касса доставщиков ─────────────

export async function cashOfficeView(ctx: SupplierAuth) {
  const supplierId = ctx.supplier.id;
  // Сдают кассу доставщики и администраторы, которые развозят сами; владельцу сдавать некому
  const members = await db.supplierMember.findMany({ where: { supplierId, role: { in: ["COURIER", "ADMIN"] } }, include: { user: true }, orderBy: { createdAt: "asc" } });
  const rows = await Promise.all(
    members.map(async (c) => {
      const [cash, history] = await Promise.all([courierCash(supplierId, c.userId), db.cashHandover.findMany({ where: { supplierId, courierId: c.userId }, orderBy: { createdAt: "desc" }, take: 5 })]);
      return {
        visible: (c.isActive && isDeliverer(c)) || cash.onHand !== 0,
        row: {
          courierId: c.userId,
          name: c.user.fullName,
          phone: c.user.phone,
          isActive: c.isActive,
          // Наличные на руках: получено при доставке минус принятое поставщиком
          onHand: cash.onHand,
          today: cash.today,
          todayOrders: cash.todayOrders,
          handovers: history.map((h) => ({ id: h.id, amount: num(h.amount), onHand: num(h.onHand), diff: Math.round((num(h.onHand) - num(h.amount)) * 100) / 100, comment: h.comment, at: iso(h.createdAt) })),
        },
      };
    }),
  );
  const couriers = rows.filter((r) => r.visible).map((r) => r.row);
  return { totalOnHand: Math.round(couriers.reduce((s, c) => s + c.onHand, 0) * 100) / 100, couriers };
}

// ───────────── Акции ─────────────

export async function promotionsView(ctx: SupplierAuth, t: T) {
  const rows = await db.bonusPromotion.findMany({
    where: { supplierId: ctx.supplier.id },
    include: { triggerUnit: { include: { product: true } }, giftUnit: { include: { product: true } } },
    orderBy: { createdAt: "desc" },
  });
  const now = new Date();
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    triggerUnitId: p.triggerUnitId,
    triggerName: p.triggerUnit.product.name,
    triggerUnitLabel: t(unitName(p.triggerUnit)),
    triggerQty: num(p.triggerQty),
    giftUnitId: p.giftUnitId,
    giftName: p.giftUnit.product.name,
    giftUnitLabel: t(unitName(p.giftUnit)),
    giftQty: num(p.giftQty),
    // true — подарок за каждые triggerQty, false — один раз на заказ
    repeatable: p.repeatable,
    startsAt: iso(p.startsAt),
    endsAt: iso(p.endsAt),
    isActive: p.isActive,
    // Действует прямо сейчас
    running: p.isActive && p.startsAt <= now && p.endsAt >= now,
  }));
}

// ───────────── Команда ─────────────

export async function teamView(ctx: SupplierAuth) {
  const rows = await db.supplierMember.findMany({ where: { supplierId: ctx.supplier.id }, include: { user: true }, orderBy: { createdAt: "asc" } });
  const me = ctx.membership.role;
  return rows.map((m) => {
    const self = m.userId === ctx.user.id;
    return {
      id: m.id,
      userId: m.userId,
      name: m.user.fullName,
      phone: m.user.phone,
      role: m.role,
      isActive: m.isActive,
      // Развозит заказы сам (для владельца и администратора)
      delivers: m.delivers,
      me: self,
      can: { manage: !self && canManageMember(me, m.role), setDelivers: canSetDelivers(me, m.role, self) },
    };
  });
}

// ───────────── Отчёт ─────────────

export async function reportView(ctx: SupplierAuth, opts: { period?: string; from?: string; to?: string }) {
  const period = parsePeriod(opts.period);
  const range = periodRange(period, new Date(), { from: opts.from, to: opts.to });
  if (range.to.getTime() - range.from.getTime() > 400 * 86_400_000) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { from: ["Неверная дата"] });
  const r = await buildReport({ from: range.from, to: range.to, supplierId: ctx.supplier.id });
  return {
    period,
    from: iso(range.from),
    // Конец периода не включается
    to: iso(range.to),
    sales: { turnover: r.sales.turnover, orders: r.sales.orders, placed: r.sales.placed, byProduct: r.sales.byProduct.slice(0, 50), byCategory: r.sales.byCategory, byShop: r.sales.byShop.slice(0, 50) },
    finance: { ordersSum: r.finance.ordersSum, paid: r.finance.paid, debtFormed: r.finance.debtFormed, repaid: r.finance.repaid, corrections: r.finance.corrections, currentDebt: r.finance.currentDebt, commission: r.finance.commission, debtors: r.finance.debtors.slice(0, 50).map((d) => ({ shop: d.shop, balance: d.balance })) },
    products: r.products,
    logistics: r.logistics,
    replacements: r.replacements,
  };
}

// ───────────── Накладная ─────────────

// Накладная по полученному заказу: фактически переданное и принятое. Одинакова для магазина
// и поставщика; приложение сохраняет её и показывает без связи.
export async function invoiceView(orderId: string, owner: { supplierId?: string; shopId?: string }, t: T) {
  const o = await db.order.findUnique({ where: { id: orderId }, include: { supplier: true, shop: true, courier: true, items: { orderBy: { createdAt: "asc" } } } });
  if (!o || (owner.supplierId && o.supplierId !== owner.supplierId) || (owner.shopId && o.shopId !== owner.shopId) || o.status === "DRAFT") throw new ApiError(404, "not_found", "Заказ не найден");
  if (!RECEIVED.includes(o.status)) throw new ApiError(422, "rejected", "Заказ не найден или ещё не получен");
  const lines = o.items.map((i, n) => {
    const accepted = num(i.acceptedQty);
    return {
      n: n + 1,
      name: i.productName,
      kind: i.kind,
      kindText: i.kind === "REGULAR" ? null : t(ITEM_KIND_LABEL[i.kind]),
      unitLabel: t(i.unitLabel),
      ordered: num(i.qty),
      delivered: num(i.deliveredQty),
      accepted,
      notAccepted: Math.max(0, Math.round((num(i.deliveredQty) - accepted) * 1000) / 1000),
      price: num(i.price),
      sum: i.kind === "BONUS" ? 0 : lineTotal(num(i.price), accepted),
    };
  });
  return {
    orderId: o.id,
    number: o.number,
    date: iso(o.completedAt),
    status: o.status,
    supplier: { name: o.supplier.legalName, displayName: o.supplier.displayName, inn: o.supplier.inn, address: o.supplier.legalAddress, phone: o.supplier.phone },
    recipient: { name: o.shop.name, inn: o.shop.inn, address: o.deliveryAddress, phone: o.contactPhone ?? o.shop.phone, contactName: o.contactName },
    lines,
    total: num(o.total),
    payment: {
      receivedAmount: numOrNull(o.receivedAmount),
      receivedMethod: o.receivedMethod,
      orderDebt: numOrNull(o.orderDebt),
      correctionTotal: num(o.correctionTotal),
      // Для чека: сколько из полученного ушло в погашение старого долга и переплата
      paidToDebt: num(o.paidToDebt),
      overpaid: num(o.overpaid),
    },
    // Для чека: общий долг магазина перед поставщиком сейчас (>0 — долг, <0 — переплата)
    shopBalance: (await accountState(db, o.shopId, o.supplierId)).balance,
    // Когда магазин подтвердил получение по QR-коду
    qrUsedAt: iso(o.qrUsedAt),
    handedBy: o.courier?.fullName ?? null,
    acceptedBy: o.contactName,
    updatedAt: iso(o.updatedAt),
  };
}
