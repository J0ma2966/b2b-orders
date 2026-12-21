import Link from "next/link";
import { ExportLink } from "@/components/ui/export-link";
import { Badge, Card, EmptyState, PageHeader, cn } from "@/components/ui";
import { PeriodTabs, ReportView } from "@/components/reports/report-view";
import { SalesChart } from "@/components/reports/sales-chart";
import { requireActiveSupplier } from "@/lib/auth/current";
import { parsePeriod, periodRange, salesSeries, toLocalDateInput } from "@/lib/report-core";
import { buildReport, soldPoints, supplierDeliveries, type DeliveryRow } from "@/lib/reports";
import { ORDER_STATUS_COLOR, ORDER_STATUS_LABEL } from "@/lib/order-core";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/core";

const TABS = [
  ["overview", "Обзор"],
  ["deliveries", "Доставки"],
  ["couriers", "Доставщики"],
  ["details", "Подробно"],
] as const;
type Tab = (typeof TABS)[number][0];

// Отчёты: период → обзор с графиком, каждая доставка (когда заказан, когда и кто доставил),
// доставщики с историей заказов, подробные таблицы
export default async function SupplierReportsPage({ searchParams }: PageProps<"/supplier/reports">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as Tab) : "overview";
  const courierId = typeof sp.courier === "string" ? sp.courier : "";
  const allTime = sp.all === "1" && !!courierId;
  const period = parsePeriod(sp.period);
  const range = periodRange(period, new Date(), { from: typeof sp.from === "string" ? sp.from : undefined, to: typeof sp.to === "string" ? sp.to : undefined });
  const from = toLocalDateInput(range.from);
  const to = toLocalDateInput(new Date(range.to.getTime() - 1));
  const keep = { tab, ...(courierId && { courier: courierId }) };
  const href = (p: Record<string, string>) => `/supplier/reports?${new URLSearchParams({ period, ...(period === "custom" && { from, to }), ...p })}`;

  const report = tab === "overview" || tab === "details" ? await buildReport({ ...range, supplierId: ctx.supplier.id }) : null;
  return (
    <>
      <PageHeader title="Отчёты" subtitle={allTime ? t("За всё время") : `${from} — ${to}`} actions={<ExportLink href={`/api/export/supplier/report?period=custom&from=${from}&to=${to}`} />} />
      <PeriodTabs base="/supplier/reports" period={period} params={keep} from={from} to={to} />
      <nav className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4" data-testid="report-tabs">
        {TABS.map(([k, label]) => (
          <Link
            key={k}
            href={href({ tab: k })}
            data-tab={k}
            className={cn("shrink-0 rounded-xl px-4 py-2 text-sm font-semibold ring-1", tab === k ? "bg-emerald-600 text-white ring-emerald-600" : "bg-surface text-gray-700 ring-gray-200")}
          >
            {t(label)}
          </Link>
        ))}
      </nav>
      {report && tab === "overview" && <Overview t={t} report={report} points={salesSeries(await soldPoints({ supplierId: ctx.supplier.id, ...range }), range.from, range.to).points} href={href} />}
      {tab === "deliveries" && (
        <Deliveries
          t={t}
          rows={await supplierDeliveries({ supplierId: ctx.supplier.id, from: allTime ? null : range.from, to: allTime ? null : range.to, courierId: courierId || undefined })}
          couriers={await supplierDeliveries({ supplierId: ctx.supplier.id, from: range.from, to: range.to })}
          courierId={courierId}
          allTime={allTime}
          href={href}
        />
      )}
      {tab === "couriers" && <Couriers t={t} rows={await supplierDeliveries({ supplierId: ctx.supplier.id, from: range.from, to: range.to })} href={href} />}
      {report && tab === "details" && <ReportView r={report} scope="supplier" />}
    </>
  );
}

type Href = (p: Record<string, string>) => string;

function Overview({ t, report: r, points, href }: { t: T; report: Awaited<ReturnType<typeof buildReport>>; points: ReturnType<typeof salesSeries>["points"]; href: Href }) {
  const avg = r.sales.orders ? r.sales.turnover / r.sales.orders : 0;
  return (
    <div className="space-y-4">
      <Card data-testid="report-overview">
        <div className="text-sm text-gray-500">{t("Продано за период")}</div>
        <div className="text-3xl font-bold tabular-nums">{t.money(r.sales.turnover)}</div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Kpi t={t} label="Доставлено заказов" value={String(r.sales.orders)} />
          <Kpi t={t} label="Средний заказ" value={t.money(Math.round(avg))} />
          <Kpi t={t} label="Получено денег" value={t.money(r.finance.paid)} />
          <Kpi t={t} label="Ушло в долг" value={t.money(r.finance.debtFormed)} tone={r.finance.debtFormed > 0 ? "text-red-700" : undefined} />
        </div>
        <div className="mt-5">
          <SalesChart points={points} t={t} />
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Top t={t} title="Лучшие товары" rows={r.products.top.slice(0, 5)} more={href({ tab: "details" })} />
        <Top t={t} title="Лучшие магазины" rows={r.sales.byShop.slice(0, 5)} more={href({ tab: "details" })} />
      </div>
    </div>
  );
}

function Kpi({ t, label, value, tone }: { t: T; label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2">
      <div className={cn("text-base font-bold tabular-nums sm:text-lg", tone)}>{value}</div>
      <div className="text-xs text-gray-500">{t(label)}</div>
    </div>
  );
}

function Top({ t, title, rows, more }: { t: T; title: string; rows: { key: string; amount: number }[]; more: string }) {
  const max = Math.max(...rows.map((r) => r.amount), 1);
  return (
    <Card>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-semibold">{t(title)}</h2>
        <Link href={more} className="text-sm text-brand-600">{t("Все →")}</Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">{t("Нет данных")}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.key} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{t(r.key)}</span>
                <b className="shrink-0 tabular-nums">{t.money(r.amount)}</b>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-gray-100">
                <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(r.amount / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function courierList(rows: DeliveryRow[]) {
  const map = new Map<string, { id: string; name: string; delivered: number; partial: number; failed: number; sum: number; received: number; last: Date | null }>();
  for (const r of rows) {
    if (!r.courierId) continue;
    const c = map.get(r.courierId) ?? { id: r.courierId, name: r.courier ?? "—", delivered: 0, partial: 0, failed: 0, sum: 0, received: 0, last: null };
    if (r.status === "NOT_DELIVERED") c.failed++;
    else {
      c.delivered++;
      if (r.status === "PARTIALLY_ACCEPTED") c.partial++;
      c.sum += r.value;
      c.received += r.received;
    }
    if (r.deliveredAt && (!c.last || r.deliveredAt > c.last)) c.last = r.deliveredAt;
    map.set(r.courierId, c);
  }
  return [...map.values()].sort((a, b) => b.delivered - a.delivered);
}

function Deliveries({ t, rows, couriers, courierId, allTime, href }: { t: T; rows: DeliveryRow[]; couriers: DeliveryRow[]; courierId: string; allTime: boolean; href: Href }) {
  const list = courierList(couriers);
  const name = rows.find((r) => r.courierId === courierId)?.courier ?? list.find((c) => c.id === courierId)?.name;
  return (
    <div className="space-y-3">
      {/* Чьи доставки: все или одного доставщика (его история) */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4" data-testid="courier-chips">
        <Link href={href({ tab: "deliveries" })} className={cn("shrink-0 rounded-full px-3 py-1.5 text-sm ring-1", !courierId ? "bg-gray-900 text-white ring-gray-900" : "bg-surface ring-gray-200")}>
          {t("Все доставщики")}
        </Link>
        {list.map((c) => (
          <Link key={c.id} href={href({ tab: "deliveries", courier: c.id })} className={cn("shrink-0 rounded-full px-3 py-1.5 text-sm ring-1", courierId === c.id ? "bg-cyan-600 text-white ring-cyan-600" : "bg-surface ring-gray-200")}>
            {t.person(c.name)} · {c.delivered}
          </Link>
        ))}
      </div>
      {courierId && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t("История заказов: {name}", { name: t.person(name ?? "—") })}</span>
          <Link href={href({ tab: "deliveries", courier: courierId, ...(allTime ? {} : { all: "1" }) })} className="rounded-full bg-surface px-3 py-1 ring-1 ring-gray-200" data-testid="all-time">
            {allTime ? t("Только за период") : t("За всё время")}
          </Link>
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState>{t("За период доставок нет")}</EmptyState>
      ) : (
        <Card className="p-0 sm:p-0">
          <div className="hidden grid-cols-[5rem_1fr_9rem_9rem_10rem_8rem] gap-3 border-b border-gray-100 px-4 py-2 text-xs font-medium text-gray-500 md:grid">
            <span>{t("Заказ")}</span>
            <span>{t("Магазин")}</span>
            <span>{t("Заказан")}</span>
            <span>{t("Доставлен")}</span>
            <span>{t("Кто доставил")}</span>
            <span className="text-right">{t("Сумма")}</span>
          </div>
          <ul className="divide-y divide-gray-100" data-testid="deliveries">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/supplier/orders/${r.id}`} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-4 py-3 text-sm hover:bg-gray-50 md:grid-cols-[5rem_1fr_9rem_9rem_10rem_8rem] md:items-center">
                  <span className="font-semibold md:font-medium">№{r.number}<span className="font-normal text-gray-600 md:hidden"> · {r.shop}</span></span>
                  <b className="text-right tabular-nums md:order-last">{t.money(r.value)}</b>
                  <span className="hidden truncate md:block">{r.shop}</span>
                  <span className="text-xs text-gray-500 md:text-sm md:text-gray-700">
                    <span className="md:hidden">{t("Заказан")} </span>
                    {t.dateTime(r.placedAt)}
                  </span>
                  <span className="col-span-2 text-xs text-gray-500 md:col-span-1 md:text-sm md:text-gray-700">
                    {r.status === "NOT_DELIVERED" ? (
                      <Badge color={ORDER_STATUS_COLOR[r.status]}>{t(ORDER_STATUS_LABEL[r.status])}</Badge>
                    ) : (
                      <>
                        <span className="md:hidden">{t("Доставлен")} </span>
                        {t.dateTime(r.deliveredAt)}
                      </>
                    )}
                  </span>
                  <span className="col-span-2 text-xs font-medium text-cyan-800 md:col-span-1 md:text-sm">
                    <span className="md:hidden">{t("Доставил:")} </span>
                    {r.courier ? t.person(r.courier) : "—"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {rows.length === 500 && <p className="text-xs text-gray-500">{t("Показаны последние 500 доставок")}</p>}
    </div>
  );
}

function Couriers({ t, rows, href }: { t: T; rows: DeliveryRow[]; href: Href }) {
  const list = courierList(rows);
  if (list.length === 0) return <EmptyState>{t("За период доставок нет")}</EmptyState>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="courier-cards">
      {list.map((c) => (
        <Card key={c.id}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">{t.person(c.name)}</h2>
            {c.last && <span className="text-xs text-gray-500">{t("последняя {date}", { date: t.dateTime(c.last) })}</span>}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Stat t={t} n={c.delivered} label="доставил" tone="bg-emerald-50 text-emerald-800" />
            <Stat t={t} n={c.partial} label="частично" tone="bg-orange-50 text-orange-800" />
            <Stat t={t} n={c.failed} label="не доставил" tone="bg-red-50 text-red-700" />
          </div>
          <div className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">{t("Заказы на сумму")}</span><b className="tabular-nums">{t.money(c.sum)}</b></div>
            <div className="flex justify-between"><span className="text-gray-500">{t("Принял денег")}</span><b className="tabular-nums">{t.money(c.received)}</b></div>
          </div>
          <Link href={href({ tab: "deliveries", courier: c.id })} className="mt-3 block rounded-xl bg-cyan-50 py-2 text-center text-sm font-semibold text-cyan-800 ring-1 ring-cyan-200" data-testid="courier-history">
            {t("История заказов →")}
          </Link>
        </Card>
      ))}
    </div>
  );
}

function Stat({ t, n, label, tone }: { t: T; n: number; label: string; tone: string }) {
  return (
    <div className={cn("rounded-xl py-2", tone)}>
      <div className="text-xl font-bold tabular-nums">{n}</div>
      <div className="text-[11px]">{t(label)}</div>
    </div>
  );
}
