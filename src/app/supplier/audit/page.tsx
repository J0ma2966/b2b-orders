import Link from "next/link";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { LoadMore } from "@/components/ui/load-more";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import type { AuditChange } from "@/lib/audit";
import { auditLines, auditTitle } from "@/lib/audit-text";
import { unitName } from "@/lib/catalog";
import { ORDER_STATUS_LABEL } from "@/lib/order-core";
import type { Prisma } from "@/generated/prisma/client";
import { getT } from "@/lib/i18n/server";

const ENTITIES: [string, string][] = [
  ["Product", "Товары"],
  ["ProductUnit", "Цены и остатки"],
  ["Order", "Заказы"],
  ["ShopAccount", "Долги и оплаты"],
  ["SupplierMember", "Сотрудники"],
  ["BonusPromotion", "Акции"],
  ["Replacement", "Замены"],
  ["ReturnedItem", "Возвращённые"],
  ["Supplier", "Настройки компании"],
];
// Раздел из фильтра → какие записи в него входят
const GROUP: Record<string, string[]> = {
  ShopAccount: ["ShopAccount", "DebtEntry", "Shop"],
  Supplier: ["Supplier", "MinOrderLimit", "Dealer"],
};

const TZ = 5 * 3_600_000;
const dayKey = (d: Date) => new Date(d.getTime() + TZ).toISOString().slice(0, 10);
const hm = (d: Date) => new Date(d.getTime() + TZ).toISOString().slice(11, 16);

// Журнал действий (ТЗ п. 84) человеческим языком: что сделали, с чем, кто и когда; по дням
export default async function SupplierAuditPage({ searchParams }: PageProps<"/supplier/audit">) {
  const t = await getT();
  const ctx = await requireActiveSupplier(["OWNER", "ADMIN"]);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const entity = typeof sp.status === "string" && sp.status ? sp.status : undefined;
  const shown = shownFrom(sp, SUPPLIER_STEP);
  // Поиск — по имени сотрудника
  const who = q ? await db.user.findMany({ where: { fullName: { contains: q, mode: "insensitive" } }, select: { id: true }, take: 50 }) : [];
  const where: Prisma.AuditLogWhereInput = {
    supplierId: ctx.supplier.id,
    ...(entity && { entity: { in: GROUP[entity] ?? [entity] } }),
    ...(q && { actorUserId: { in: who.map((u) => u.id) } }),
  };
  const [total, rows] = await Promise.all([db.auditLog.count({ where }), db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: shown })]);

  // Имена: люди, товары, заказы, магазины
  const ids = (e: string[]) => [...new Set(rows.filter((r) => e.includes(r.entity) && r.entityId).map((r) => r.entityId!))];
  const userIds = [...new Set(rows.flatMap((r) => [r.actorUserId, r.onBehalfOfUserId]).filter((x): x is string => !!x))];
  const [users, products, units, orders, shops, members] = await Promise.all([
    db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } }),
    db.product.findMany({ where: { id: { in: ids(["Product"]) }, supplierId: ctx.supplier.id }, select: { id: true, name: true } }),
    db.productUnit.findMany({ where: { id: { in: ids(["ProductUnit"]) }, product: { supplierId: ctx.supplier.id } }, select: { id: true, kind: true, customName: true, product: { select: { name: true } } } }),
    db.order.findMany({ where: { id: { in: ids(["Order"]) }, supplierId: ctx.supplier.id }, select: { id: true, number: true } }),
    db.shop.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.shopId).filter((x): x is string => !!x))] } }, select: { id: true, name: true } }),
    db.supplierMember.findMany({ where: { id: { in: ids(["SupplierMember"]) }, supplierId: ctx.supplier.id }, select: { id: true, user: { select: { fullName: true } } } }),
  ]);
  const userName = new Map(users.map((u) => [u.id, t.person(u.fullName)]));
  const what = new Map<string, { text: string; href?: string }>([
    ...products.map((p): [string, { text: string; href?: string }] => [p.id, { text: p.name, href: `/supplier/catalog/${p.id}` }]),
    ...units.map((u): [string, { text: string; href?: string }] => [u.id, { text: `${u.product.name} · ${t(unitName(u))}`, href: `/supplier/stock/${u.id}` }]),
    ...orders.map((o): [string, { text: string; href?: string }] => [o.id, { text: t("Заказ №{n}", { n: o.number ?? "—" }), href: `/supplier/orders/${o.id}` }]),
    ...members.map((m): [string, { text: string; href?: string }] => [m.id, { text: t.person(m.user.fullName) }]),
  ]);
  const shopName = new Map(shops.map((s) => [s.id, s.name]));
  const statusWords = Object.fromEntries(Object.entries(ORDER_STATUS_LABEL).map(([k, v]) => [k, t(v)]));

  const days = new Map<string, typeof rows>();
  for (const r of rows) days.set(dayKey(r.createdAt), [...(days.get(dayKey(r.createdAt)) ?? []), r]);

  return (
    <>
      <PageHeader title="Журнал действий" subtitle="Кто и что менял в вашей компании" />
      <FilterBar q={q} status={entity} statuses={ENTITIES} allLabel="Все разделы" placeholder="Имя сотрудника" />
      {rows.length === 0 ? (
        <EmptyState>{t("Записей нет")}</EmptyState>
      ) : (
        <div className="space-y-4" data-testid="audit-days">
          {[...days].map(([day, list]) => (
            <section key={day}>
              <h2 className="mb-1.5 px-1 text-sm font-semibold text-gray-600">{t.day(`${day}T12:00:00+05:00`)}</h2>
              <Card className="p-0 sm:p-0">
                <ul className="divide-y divide-gray-100">
                  {list.map((r) => {
                    const obj = r.entityId ? what.get(r.entityId) : undefined;
                    const shop = r.shopId ? shopName.get(r.shopId) : undefined;
                    const lines = auditLines(r.changes as AuditChange[] | null, statusWords);
                    return (
                      <li key={r.id} className="px-4 py-3 text-sm" data-testid="audit-row">
                        <div className="flex items-baseline justify-between gap-3">
                          <b className="min-w-0 text-[15px]">{t(auditTitle(r.action, r.entity))}</b>
                          <span className="shrink-0 text-gray-500 tabular-nums">{hm(r.createdAt)}</span>
                        </div>
                        {(obj || shop) && (
                          <div className="mt-0.5 text-gray-800">
                            {obj?.href ? <Link href={obj.href} className="font-medium text-brand-700 underline-offset-2 hover:underline">{obj.text}</Link> : obj?.text}
                            {obj && shop ? " · " : ""}
                            {shop}
                          </div>
                        )}
                        {lines.length > 0 && (
                          <ul className="mt-1.5 space-y-0.5 rounded-xl bg-gray-50 px-3 py-2">
                            {lines.slice(0, 4).map((l, i) => (
                              <li key={i} className="text-gray-700">
                                {t(l.label)}:{" "}
                                {"changed" in l ? (
                                  t("изменено")
                                ) : l.old === "—" ? (
                                  <b className="font-semibold">{t(l.new)}</b>
                                ) : (
                                  <>
                                    <span className="text-gray-500">{t(l.old)}</span> → <b className="font-semibold">{t(l.new)}</b>
                                  </>
                                )}
                              </li>
                            ))}
                            {lines.length > 4 && <li className="text-gray-500">{t("и ещё {n}", { n: lines.length - 4 })}</li>}
                          </ul>
                        )}
                        {r.comment && <div className="mt-1 text-gray-600">{t(r.comment)}</div>}
                        <div className="mt-1 text-gray-500">
                          {r.actorUserId ? userName.get(r.actorUserId) ?? "—" : t("Система")}
                          {r.onBehalfOfUserId && <span className="text-amber-700"> · {t("от имени {name}", { name: userName.get(r.onBehalfOfUserId) })}</span>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
      <LoadMore shown={rows.length} total={total} basePath="/supplier/audit" params={{ q, status: entity }} step={SUPPLIER_STEP} />
    </>
  );
}
