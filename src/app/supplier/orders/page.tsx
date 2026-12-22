import { ExportLink } from "@/components/ui/export-link";
import Link from "next/link";
import { Truck } from "lucide-react";
import { cn, EmptyState, PageHeader, actionLink } from "@/components/ui";
import { BULK_FORM, BulkBar } from "@/components/orders/bulk-bar";
import { paymentDue, supplierDebtStates } from "@/lib/accounts";
import { DebtFlag } from "@/components/supplier/debt";
import { LoadMore } from "@/components/ui/load-more";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import { OrdersList } from "@/components/orders/order-view";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { bucketOf, CLOSED, orderStatusFilter, ORDER_BUCKETS, tashkentDay, TODAY_DELIVERY_STATUSES, type OrderBucket } from "@/lib/order-core";
import type { Prisma } from "@/generated/prisma/client";
import { getT } from "@/lib/i18n/server";
import { delivererWhere } from "@/lib/supplier-roles";

export default async function SupplierOrdersPage({ searchParams }: PageProps<"/supplier/orders">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  // По 15 заказов, дальше «Показать ещё»
  const shown = shownFrom(sp, SUPPLIER_STEP);
  // Сколько заказов в каждой кнопке. Без выбора открываем первую непустую: проблемы, новые, сборка…
  const grouped = await db.order.groupBy({ by: ["status"], where: { supplierId: ctx.supplier.id, status: { not: "DRAFT" } }, _count: true });
  const byStatus = new Map(grouped.map((g) => [g.status, g._count]));
  const counts = Object.fromEntries(ORDER_BUCKETS.map((b) => [b.key, b.statuses.reduce((n, st) => n + (byStatus.get(st) ?? 0), 0)])) as Record<OrderBucket, number>;
  const status = typeof sp.status === "string" ? sp.status : (ORDER_BUCKETS.find((b) => b.key !== "closed" && counts[b.key] > 0)?.key ?? "closed");
  const bucket = bucketOf(status);
  // Открыт с плитки главной (?status=…) — экран одной цели: только этот список, без ряда кнопок
  const focused = typeof sp.status === "string";
  const searchable = !focused || status === "all" || bucket === "closed";
  // «Доставки сегодня» — по дате доставки, по доставщикам
  const today = status === "today";
  const n = Number(q.replace(/^№/, ""));
  const where: Prisma.OrderWhereInput = {
    supplierId: ctx.supplier.id,
    ...(today ? { deliveryDate: tashkentDay(new Date()), status: { in: TODAY_DELIVERY_STATUSES } } : { status: orderStatusFilter(status) }),
    ...(q && { OR: [...(Number.isInteger(n) && n > 0 ? [{ number: n }] : []), { shop: { name: { contains: q, mode: "insensitive" as const } } }] }),
  };
  const transit = (bucket === "transit" || today) && !q;
  const [total, rows, couriers] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where,
      include: { shop: true, courier: true, items: { where: { kind: "FORCED" }, select: { kind: true } } },
      orderBy: transit ? [{ courierId: "asc" }, { placedAt: "desc" }] : { placedAt: "desc" },
      take: shown,
    }),
    db.supplierMember.findMany({ where: { supplierId: ctx.supplier.id, ...delivererWhere }, include: { user: true } }),
  ]);
  // Цвет денег магазина на новых заказах: просрочка — только с оплатой, долг в срок, переплата
  const debts = await supplierDebtStates(ctx.supplier.id, { shopIds: [...new Set(rows.filter((o) => o.status === "PLACED").map((o) => o.shopId))] });
  // Л1: заказ выше доступного кредита магазина — сколько нужно получить при доставке
  const overLimit = new Map<string, number>();
  await Promise.all(
    rows
      .filter((o) => !CLOSED.includes(o.status))
      .map(async (o) => {
        const due = await paymentDue(db, { id: o.id, shopId: o.shopId, supplierId: o.supplierId, total: Number(o.total), placedAt: o.placedAt });
        if (due.overLimit > 0) overLimit.set(o.id, due.overLimit);
      }),
  );
  // «В пути» — по доставщикам: у каждого свой блок с числом заказов
  const groups: { key: string; title: string | null; rows: typeof rows }[] = [];
  for (const o of rows) {
    const key = transit ? (o.courierId ?? "-") : "all";
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, title: transit ? (o.courier ? t.person(o.courier.fullName) : t("Без доставщика")) : null, rows: [] }));
    g.rows.push(o);
  }
  const bulk = bucket === "new" || bucket === "work" || bucket === "ready";
  const list = (r: typeof rows) => (
    <OrdersList
      rows={r}
      selectForm={bulk ? BULK_FORM : undefined}
      href={(id) => `/supplier/orders/${id}`}
      party={(o) => o.shop.name}
      extra={(o) => (
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
          {o.deliveryDate && <span className="text-gray-500">{t("доставка {date}", { date: t.date(o.deliveryDate) })}</span>}
          {o.courier && !transit && <span className="text-gray-500">{o.courier.fullName}</span>}
          {overLimit.has(o.id) && <span className="font-medium text-red-600">{t("выше лимита на {sum}", { sum: t.money(overLimit.get(o.id)) })}</span>}
          {o.status === "PLACED" && debts.has(o.shopId) && <DebtFlag state={debts.get(o.shopId)!} t={t} className="mt-1.5 w-full" />}
        </div>
      )}
    />
  );
  return (
    <>
      <PageHeader
        title={focused ? (FOCUS_TITLE[today ? "today" : (bucket ?? "all")] ?? "Заказы") : "Заказы"}
        subtitle={focused ? t(FOCUS_HINT[today ? "today" : (bucket ?? "all")] ?? "Нажмите на заказ, чтобы открыть его") : undefined}
        actions={focused ? undefined : <><Link href="/documents/supplier/picking" className={actionLink}>{t("Лист сборки")}</Link><ExportLink href={`/api/export/supplier/orders?status=${status}`} /></>}
      />
      {/* 6 кнопок с цифрами: «Проблемы» первой, красной, если есть */}
      {!focused && <nav className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label={t("Заказы")} data-testid="order-buckets">
        {ORDER_BUCKETS.map((b) => {
          const on = bucket === b.key;
          const hot = b.key === "problems" && counts.problems > 0;
          return (
            <Link
              key={b.key}
              href={`/supplier/orders?status=${b.key}`}
              aria-current={on ? "page" : undefined}
              data-bucket={b.key}
              className={cn(
                "flex flex-col rounded-2xl px-3 py-2.5 ring-1 transition-colors",
                on ? BUCKET_ON[b.key] : hot ? "bg-red-50 text-red-700 ring-red-200" : "bg-surface text-gray-700 ring-gray-200 hover:bg-gray-50",
              )}
            >
              <span className="text-xl leading-tight font-bold tabular-nums">{counts[b.key]}</span>
              <span className="truncate text-[13px] font-medium">{t(b.label)}</span>
            </Link>
          );
        })}
      </nav>}
      {searchable && <form action="/supplier/orders" role="search" className="mb-3 flex gap-2">
        <input type="hidden" name="status" value={status} />
        <input
          name="q"
          type="search"
          defaultValue={q}
          placeholder={t("Номер или магазин")}
          aria-label={t("Номер или магазин")}
          className="block w-full rounded-2xl border-0 bg-surface px-4 py-2.5 text-base ring-1 ring-gray-200 placeholder:text-gray-400 focus:ring-2 focus:ring-brand-500 focus:outline-none sm:max-w-sm sm:text-sm"
        />
        {!focused && <Link href="/supplier/orders?status=all" className={cn(actionLink, "shrink-0")}>{t("Все заказы")}</Link>}
      </form>}
      {rows.length === 0 ? (
        <EmptyState>{focused && !q ? t(FOCUS_EMPTY[today ? "today" : (bucket ?? "all")] ?? "Заказов нет") : t("Заказов не найдено")}</EmptyState>
      ) : (
        <>
          {/* Массовые действия — только там, где они нужны: новые, сборка, готовые */}
          {bulk && (
            <div className="hidden sm:block">
              <BulkBar couriers={couriers.map((c) => ({ id: c.userId, name: c.user.fullName }))} />
            </div>
          )}
          <div className="space-y-4">
            {groups.map((g) => (
              <section key={g.key} data-testid={transit ? "courier-group" : undefined}>
                {g.title && (
                  <h2 className="mb-1.5 flex items-center gap-2 px-1 text-sm font-semibold">
                    <Truck className="size-4 text-sky-600" aria-hidden />
                    {g.title}
                    <span className="text-gray-500">· {t("{n} зак.", { n: g.rows.length })}</span>
                  </h2>
                )}
                {list(g.rows)}
              </section>
            ))}
          </div>
        </>
      )}
      <LoadMore shown={rows.length} total={total} basePath="/supplier/orders" params={{ q, status: focused ? status : undefined }} step={SUPPLIER_STEP} />
    </>
  );
}

// Выбранная кнопка — цветом своего шага (как значок статуса)
const BUCKET_ON: Record<OrderBucket, string> = {
  problems: "bg-red-600 text-white ring-red-600",
  new: "bg-violet-600 text-white ring-violet-600",
  work: "bg-amber-500 text-white ring-amber-500",
  ready: "bg-teal-600 text-white ring-teal-600",
  transit: "bg-sky-600 text-white ring-sky-600",
  closed: "bg-gray-600 text-white ring-gray-600",
};

// Экран с плитки главной: заголовок, подсказка «что здесь делать» и пустое состояние
const FOCUS_TITLE: Record<string, string> = {
  new: "Новые заказы",
  work: "В сборке",
  ready: "Готовы к отправке",
  transit: "В пути",
  problems: "Ответы магазинов",
  today: "Доставки сегодня",
  closed: "Закрытые заказы",
  all: "Все заказы",
};
const FOCUS_HINT: Record<string, string> = {
  new: "Откройте заказ, проверьте и примите его",
  work: "Откройте заказ и отметьте, что он собран",
  ready: "Откройте заказ и передайте его доставщику",
  transit: "Заказы у доставщиков, по каждому доставщику отдельно",
  problems: "Магазин просит отменить заказ или доставка не удалась — откройте и решите",
  today: "Кто что везёт сегодня, по каждому доставщику",
};
const FOCUS_EMPTY: Record<string, string> = {
  new: "Новых заказов нет",
  work: "Сейчас ничего не собирается",
  ready: "Готовых к отправке заказов нет",
  transit: "Сейчас в пути ничего нет",
  problems: "Ответов, которые ждут решения, нет",
  today: "На сегодня доставок нет",
};
