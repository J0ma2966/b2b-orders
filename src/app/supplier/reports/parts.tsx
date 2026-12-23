import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Card, EmptyState, cn, actionLink, summaryButton } from "@/components/ui";
import { SalesChart } from "@/components/reports/sales-chart";
import { parsePeriod, periodRange, salesSeries, toLocalDateInput, type Period } from "@/lib/report-core";
import { courierList, type buildReport, type DeliveryRow } from "@/lib/reports";
import { ORDER_STATUS_COLOR, ORDER_STATUS_LABEL } from "@/lib/order-core";
import type { T } from "@/lib/i18n/core";

// Отчёты поставщика — отдельные экраны с плиток главной (Продажи, По доставщикам, По магазинам,
// По товарам). На каждом только период и сам отчёт: без вкладок и рядов кнопок.

export type SP = Record<string, string | string[] | undefined>;

// Период из адреса: Сегодня / Эта неделя / Этот месяц / Этот год, свой период — отдельной кнопкой
const REPORT_PERIODS: Period[] = ["day", "week", "month", "year"];
const REPORT_PERIOD_LABEL: Record<string, string> = { day: "Сегодня", week: "Эта неделя", month: "Этот месяц", year: "Этот год" };

export function reportPeriod(sp: SP) {
  const raw = parsePeriod(sp.period);
  const period: Period = ([...REPORT_PERIODS, "custom"] as Period[]).includes(raw) ? raw : "month";
  const range = periodRange(period, new Date(), { from: typeof sp.from === "string" ? sp.from : undefined, to: typeof sp.to === "string" ? sp.to : undefined });
  const from = toLocalDateInput(range.from);
  const to = toLocalDateInput(new Date(range.to.getTime() - 1));
  return { period, range, from, to };
}

// Период словами: «22 декабря», «с 1 по 31 декабря», «с 1 января по 31 декабря 2027»
export function periodWords(t: T, from: string, to: string) {
  const at = (d: string) => `${d}T12:00:00+05:00`;
  if (from === to) return t.day(at(from));
  return t("с {from} по {to}", { from: t.day(at(from)), to: t.day(at(to)) });
}

export function SimplePeriod({ t, base, period, from, to, keep = {}, children }: { t: T; base: string; period: Period; from: string; to: string; keep?: Record<string, string>; children?: ReactNode }) {
  const href = (p: Period) => `${base}?${new URLSearchParams({ ...keep, period: p })}`;
  return (
    <div className="mb-4 space-y-2" data-testid="report-period">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {REPORT_PERIODS.map((p) => (
          <Link
            key={p}
            href={href(p)}
            aria-current={period === p ? "page" : undefined}
            className={cn("flex min-h-12 items-center justify-center rounded-xl px-2 text-center text-[15px] font-semibold ring-1", period === p ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface text-gray-800 ring-gray-300")}
          >
            {t(REPORT_PERIOD_LABEL[p])}
          </Link>
        ))}
      </div>
      <details className="group" open={period === "custom"}>
        <summary className={cn("flex min-h-12 cursor-pointer list-none items-center justify-center rounded-xl px-3 text-center text-[15px] font-semibold ring-1 [&::-webkit-details-marker]:hidden", period === "custom" ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface text-gray-800 ring-gray-300")}>
          {period === "custom" ? periodWords(t, from, to) : t("Свой период")}
        </summary>
        <form action={base} className="mt-2 grid gap-3 rounded-2xl bg-surface p-4 ring-1 ring-gray-200">
          <input type="hidden" name="period" value="custom" />
          {Object.entries(keep).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">{t("С какого дня")}</span>
            <input type="date" name="from" defaultValue={from} className="block w-full rounded-xl bg-surface px-3 py-3 text-base ring-1 ring-gray-300" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">{t("По какой день")}</span>
            <input type="date" name="to" defaultValue={to} className="block w-full rounded-xl bg-surface px-3 py-3 text-base ring-1 ring-gray-300" />
          </label>
          {children}
          <button className="min-h-12 rounded-xl bg-brand-600 text-[15px] font-semibold text-on-brand">{t("Показать")}</button>
        </form>
      </details>
    </div>
  );
}

// Список «название — сумма» с полоской (магазины, товары)
export function AmountList({ t, rows, qty, testId }: { t: T; rows: { key: string; amount: number; qty?: number; count?: number }[]; qty?: (r: { qty?: number; count?: number }) => string; testId?: string }) {
  if (rows.length === 0) return <EmptyState>{t("За период продаж нет")}</EmptyState>;
  const max = Math.max(...rows.map((r) => r.amount), 1);
  return (
    <Card className="p-0 sm:p-0">
      <ol className="divide-y divide-gray-100" data-testid={testId}>
        {rows.map((r, i) => (
          <li key={r.key} className="px-4 py-3 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate"><span className="mr-1.5 text-gray-400 tabular-nums">{i + 1}.</span>{t(r.key)}</span>
              <b className="shrink-0 tabular-nums">{t.money(r.amount)}</b>
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              <div className="h-1.5 flex-1 rounded-full bg-gray-100">
                <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(r.amount / max) * 100}%` }} />
              </div>
              {qty && <span className="shrink-0 text-xs text-gray-500">{qty(r)}</span>}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// «14 декабря, 19:26» — день словами и время
function when(t: T, d: Date | string | null | undefined) {
  if (!d) return "—";
  const time = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" }).format(new Date(d));
  return `${t.day(d)}, ${time}`;
}

type Href = (p: Record<string, string>) => string;

export function Overview({ t, report: r, points }: { t: T; report: Awaited<ReturnType<typeof buildReport>>; points: ReturnType<typeof salesSeries>["points"] }) {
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
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Top t={t} title="Лучшие товары" rows={r.products.top.slice(0, 5)} more="/supplier/reports/products" />
        <Top t={t} title="Лучшие магазины" rows={r.sales.byShop.slice(0, 5)} more="/supplier/reports/shops" />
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

export function Top({ t, title, rows, more }: { t: T; title: string; rows: { key: string; amount: number }[]; more?: string }) {
  const max = Math.max(...rows.map((r) => r.amount), 1);
  return (
    <Card className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t(title)}</h2>
        {more && <Link href={more} className={actionLink}>{t("Все →")}</Link>}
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

// Длинная история: на экране последние 500 строк, всё целиком — в Excel
const SHOWN_DELIVERIES = 500;

export function Deliveries({ t, rows, couriers, courierId, allTime, href }: { t: T; rows: DeliveryRow[]; couriers: DeliveryRow[]; courierId: string; allTime: boolean; href: Href }) {
  const list = courierList(couriers);
  const name = rows.find((r) => r.courierId === courierId)?.courier ?? list.find((c) => c.id === courierId)?.name;
  return (
    <div className="space-y-3">
      {courierId && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">{t("История заказов: {name}", { name: t.person(name ?? "—") })}</span>
          <Link href={href({ courier: courierId, ...(allTime ? {} : { all: "1" }) })} className="rounded-full bg-surface px-3 py-1 ring-1 ring-gray-200" data-testid="all-time">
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
            {rows.slice(0, SHOWN_DELIVERIES).map((r) => (
              <li key={r.id}>
                <Link href={`/supplier/orders/${r.id}`} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-4 py-3 text-sm hover:bg-gray-50 md:grid-cols-[5rem_1fr_9rem_9rem_10rem_8rem] md:items-center">
                  <span className="font-semibold md:font-medium">№{r.number}<span className="font-normal text-gray-600 md:hidden"> · {r.shop}</span></span>
                  <b className="text-right tabular-nums md:order-last">{t.money(r.value)}</b>
                  <span className="hidden truncate md:block">{r.shop}</span>
                  <span className="text-xs text-gray-500 md:text-sm md:text-gray-700">
                    <span className="md:hidden">{t("Заказан")} </span>
                    {when(t, r.placedAt)}
                  </span>
                  <span className="col-span-2 text-xs text-gray-500 md:col-span-1 md:text-sm md:text-gray-700">
                    {r.status === "NOT_DELIVERED" ? (
                      <Badge color={ORDER_STATUS_COLOR[r.status]}>{t(ORDER_STATUS_LABEL[r.status])}</Badge>
                    ) : (
                      <>
                        <span className="md:hidden">{t("Доставлен")} </span>
                        {when(t, r.deliveredAt)}
                      </>
                    )}
                  </span>
                  <span className="col-span-2 text-xs font-medium text-brand-700 md:col-span-1 md:text-sm">
                    <span className="md:hidden">{t("Доставил:")} </span>
                    {r.courier ? t.person(r.courier) : "—"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {rows.length > SHOWN_DELIVERIES && <p className="text-xs text-gray-500">{t("Показаны последние 500 доставок")}</p>}
    </div>
  );
}

export function Couriers({ t, rows, href }: { t: T; rows: DeliveryRow[]; href: Href }) {
  const list = courierList(rows);
  if (list.length === 0) return <EmptyState>{t("За период доставок нет")}</EmptyState>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="courier-cards">
      {list.map((c) => (
        <Card key={c.id}>
          <div>
            <h2 className="font-semibold">{t.person(c.name)}</h2>
            {c.last && <span className="text-sm text-gray-500">{t("последняя {date}", { date: when(t, c.last) })}</span>}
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
          <Link href={href({ courier: c.id })} className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-brand-50 text-center text-sm font-semibold text-brand-700 ring-1 ring-brand-200" data-testid="courier-history">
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
      <div className="text-xs">{t(label)}</div>
    </div>
  );
}
