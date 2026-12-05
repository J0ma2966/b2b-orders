import "server-only";
import type { Supplier } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { fileUrl } from "@/lib/storage-url";
import { paymentDue } from "@/lib/accounts";
import { ITEM_KIND_LABEL, lineTotal, ORDER_STATUS_LABEL, PAYMENT_LABEL } from "@/lib/order-core";
import { ordersForPicking, pickingSheet, type PickingFilter } from "@/lib/picking";
import { SUPPLIER_ROLE_LABEL, SUPPLIER_STATUS_LABEL, supplierTransition } from "@/lib/statuses";
import { supplierHomeData, supplierTodo, TODO_LABEL } from "@/lib/supplier-home";
import { delivererWhere } from "@/lib/supplier-roles";
import type { SupplierAuth } from "./auth";
import { ApiError } from "./http";

// Главная поставщика, заявка на проверке, режим доставки, лист сборки и накладные на отгрузку
// для мобильного API — те же данные, что на страницах сайта.

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

export async function homeView(ctx: SupplierAuth, supplier: Supplier, t: T) {
  const s = supplier;
  const active = s.status === "ACTIVE";
  const selfDeliverer = ctx.membership.delivers ? ctx.user.id : null;
  const [home, todo, history] = await Promise.all([
    supplierHomeData(s.id, active),
    active ? supplierTodo(s.id, selfDeliverer) : [],
    active ? [] : db.supplierStatusHistory.findMany({ where: { supplierId: s.id }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  return {
    supplier: { id: s.id, name: s.displayName, logo: fileUrl(s.logoPath), status: s.status, statusText: t(SUPPLIER_STATUS_LABEL[s.status]) },
    me: { fullName: t.person(ctx.user.fullName), role: ctx.membership.role, roleText: t(SUPPLIER_ROLE_LABEL[ctx.membership.role]), delivers: ctx.membership.delivers },
    // Заявка до одобрения: что ответил администратор и можно ли отправить повторно
    application: active
      ? null
      : {
          status: s.status,
          statusText: t(SUPPLIER_STATUS_LABEL[s.status]),
          // Что дополнить или причина отказа
          moderationComment: s.moderationComment,
          canResubmit: supplierTransition("resubmit", s.status) !== null,
          history: history.map((h) => ({ from: h.fromStatus, to: h.toStatus, toText: t(SUPPLIER_STATUS_LABEL[h.toStatus]), comment: h.comment ? t(h.comment) : null, at: h.createdAt.toISOString() })),
        },
    revenue: { today: home.revenue, ordersToday: home.ordersToday, yesterday: home.revenueYesterday, changePercent: home.change },
    // Незакрытые заказы по статусам и сколько «в работе»
    orders: { byStatus: home.byStatus, inWork: home.inWork },
    // Долги магазинов по цветам (как /supplier/shops summary)
    debts: home.debts,
    team: { admins: (home.members.OWNER ?? 0) + (home.members.ADMIN ?? 0), couriers: home.members.COURIER ?? 0 },
    territories: home.territories,
    // «Сделать сейчас»: только непустые пункты; key — куда вести (placed → заказы PLACED и т. п.)
    todo: todo.map((i) => ({ key: i.key, label: t(TODO_LABEL[i.key]), count: i.count, urgent: i.urgent })),
  };
}

// Режим доставки: развожу ли я сам, кто развозит и сколько у кого в работе
export async function deliveryView(ctx: SupplierAuth, t: T) {
  const supplierId = ctx.supplier.id;
  const ACTIVE = ["ASSIGNED", "IN_TRANSIT", "DELIVERY_PROBLEM"] as const;
  const me = ctx.membership;
  const [ready, deliverers, mine, myReplacements] = await Promise.all([
    db.order.count({ where: { supplierId, status: "READY" } }),
    db.supplierMember.findMany({
      where: { supplierId, ...delivererWhere },
      include: { user: { include: { _count: { select: { courierOrders: { where: { supplierId, status: { in: [...ACTIVE] } } } } } } } },
      orderBy: { createdAt: "asc" },
    }),
    me.delivers ? db.order.groupBy({ by: ["status"], where: { supplierId, courierId: ctx.user.id, status: { in: [...ACTIVE] } }, _count: true }) : [],
    me.delivers ? db.replacement.count({ where: { supplierId, courierId: ctx.user.id, status: "ASSIGNED" } }) : 0,
  ]);
  const my = Object.fromEntries(mine.map((g) => [g.status, g._count])) as Record<string, number>;
  return {
    // Включить или выключить «Сам развожу заказы»: PUT /supplier/team/{memberId} { delivers }
    memberId: me.id,
    selfDelivery: me.delivers,
    // Мои доставки (если развожу сам); работа с ними — в разделе доставщика /courier/...
    mine: me.delivers ? { assigned: my.ASSIGNED ?? 0, inTransit: my.IN_TRANSIT ?? 0, problems: my.DELIVERY_PROBLEM ?? 0, replacements: myReplacements } : null,
    // Готовы к доставке и ждут назначения
    readyToAssign: ready,
    deliverers: deliverers.map((d) => ({
      memberId: d.id,
      userId: d.userId,
      name: d.user.fullName,
      role: d.role,
      roleText: t(SUPPLIER_ROLE_LABEL[d.role]),
      me: d.userId === ctx.user.id,
      activeOrders: d.user._count.courierOrders,
    })),
  };
}

export function pickingFilter(q: { str: (k: string) => string | undefined }): PickingFilter {
  const ids = (q.str("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const d = q.str("date") ?? "";
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { date: ["Неверная дата"] });
  return { ids, date: d ? new Date(`${d}T00:00:00Z`) : null, courierId: q.str("courier") ?? null };
}

// П4: сводный лист сборки — товар, сколько всего, по каким магазинам
export async function pickingView(ctx: SupplierAuth, f: PickingFilter, t: T) {
  const orders = await ordersForPicking(ctx.supplier.id, f);
  return {
    date: f.date ? f.date.toISOString().slice(0, 10) : null,
    courierId: f.courierId ?? null,
    orders: orders.map((o) => ({ id: o.id, number: o.number, shopName: o.shop.name, status: o.status, statusText: t(ORDER_STATUS_LABEL[o.status]) })),
    lines: pickingSheet(orders).map((l) => ({
      name: l.name,
      unitLabel: t(l.unit),
      total: l.total,
      byShop: l.byShop.map((b) => ({ orderNumber: b.number, shopName: b.shop, qty: b.qty, bonus: b.bonus })),
    })),
  };
}

// П3: накладные на отгрузку — по одной на заказ
export async function shippingView(ctx: SupplierAuth, f: PickingFilter, t: T) {
  const s = ctx.supplier;
  const orders = await ordersForPicking(s.id, f);
  const dues = await Promise.all(orders.map((o) => paymentDue(db, { id: o.id, shopId: o.shopId, supplierId: o.supplierId, total: Number(o.total), placedAt: o.placedAt })));
  return {
    supplier: { name: s.legalName, inn: s.inn, phone: s.phone, address: s.legalAddress },
    invoices: orders.map((o, n) => ({
      orderId: o.id,
      number: o.number,
      status: o.status,
      statusText: t(ORDER_STATUS_LABEL[o.status]),
      recipient: { name: o.shop.name, address: o.deliveryAddress, phone: o.contactPhone ?? o.shop.phone, contactName: o.contactName },
      deliveryDate: o.deliveryDate ? o.deliveryDate.toISOString().slice(0, 10) : null,
      courierName: o.courier?.fullName ?? null,
      paymentMethod: o.paymentMethod,
      paymentMethodText: o.paymentMethod ? t(PAYMENT_LABEL[o.paymentMethod]) : null,
      lines: o.items.map((i, k) => ({
        n: k + 1,
        name: i.productName,
        kind: i.kind,
        kindText: i.kind === "REGULAR" ? null : t(ITEM_KIND_LABEL[i.kind]),
        unitLabel: t(i.unitLabel),
        qty: Number(i.qty),
        price: i.kind === "BONUS" ? 0 : Number(i.price),
        sum: i.kind === "BONUS" ? 0 : lineTotal(Number(i.price), Number(i.qty)),
      })),
      total: Number(o.total),
      // Сколько нужно получить при доставке (сверх доступного кредита); 0 — можно в долг
      paymentRequired: dues[n].required,
      placedAt: iso(o.placedAt),
    })),
  };
}
