import Link from "next/link";
import { ChevronRight, TrendingDown, TrendingUp, Truck } from "lucide-react";
import { Alert, Badge, cn, actionLink } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { CountUp } from "@/components/ui/count-up";
import { requireSupplier } from "@/lib/auth/current";
import { SUPPLIER_ROLE_LABEL, SUPPLIER_STATUS_COLOR, SUPPLIER_STATUS_LABEL, supplierTransition } from "@/lib/statuses";
import { resubmitSupplierAction } from "./actions";
import { SupportLink } from "@/components/support-link";
import { getT } from "@/lib/i18n/server";
import { supplierHomeData, supplierTodoCounts, todoItems, TODO_LABEL, type TodoKey } from "@/lib/supplier-home";
import { cashOnHandTotal } from "@/lib/cash";
import { db } from "@/lib/db";
import { tashkentDay, TODAY_PENDING_STATUSES } from "@/lib/order-core";
import { tileBadges, tileGroups } from "./tiles";
import { HomeTiles } from "@/components/supplier/home-tiles";
import { TilesEditor } from "@/components/supplier/tiles-editor";
// Главная приложения поставщика: выручка за сегодня, заказы, расчёты с магазинами по цветам и «Сделать сейчас»
export default async function SupplierHome({ searchParams }: PageProps<"/supplier">) {
  const t = await getT();
  const editTiles = (await searchParams).tiles === "edit";
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const s = ctx.supplier;
  const active = s.status === "ACTIVE";
  const now = new Date();
  const home = await supplierHomeData(s.id, active, now);
  const { byStatus, revenue, change } = home;
  const [counts, onHand, todayLeft, newShops] = active
    ? await Promise.all([
        supplierTodoCounts(s.id, ctx.membership.delivers ? ctx.auth.user.id : null),
        s.salesMode === "SELF" ? Promise.resolve(0) : cashOnHandTotal(s.id),
        db.order.count({ where: { supplierId: s.id, deliveryDate: tashkentDay(now), status: { in: TODAY_PENDING_STATUSES } } }),
        // Как фильтр «Новые магазины» на странице «Магазины»
        db.shop.count({ where: { status: "NEW", OR: [{ orders: { some: { supplierId: s.id, status: { not: "DRAFT" } } } }, { accounts: { some: { supplierId: s.id } } }] } }),
      ])
    : [null, 0, 0, 0];
  const todo = counts ? todoList(counts) : [];
  const groups = tileGroups(s.salesMode, ctx.membership.hiddenTiles);
  const tileCounts = counts && {
    ...counts,
    work: (byStatus.ACCEPTED ?? 0) + (byStatus.ASSEMBLING ?? 0),
    today: todayLeft,
    newShops,
  };
  const canResubmit = supplierTransition("resubmit", s.status) !== null;
  return (
    <div className="stagger space-y-4">
      {/* Фиолетовая шапка: на телефоне — во всю ширину под верхней панелью */}
      <section className="supplier-hero relative -mx-4 -mt-4 overflow-hidden px-5 pt-5 pb-16 text-white sm:mx-0 sm:mt-0 sm:rounded-3xl sm:pb-14">
        <div className="relative flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/18 text-base font-bold" aria-hidden>
            {initials(s.displayName)}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-lg leading-tight font-semibold">{s.displayName}</h1>
            <div className="mt-0.5 flex items-center gap-2 text-sm text-white/80">
              {!active && <Badge color={SUPPLIER_STATUS_COLOR[s.status]}>{SUPPLIER_STATUS_LABEL[s.status]}</Badge>}
              <span className="truncate">{t.person(ctx.auth.user.fullName)} · {t(SUPPLIER_ROLE_LABEL[ctx.membership.role])}</span>
            </div>
          </div>
        </div>
        {active && (
          <Link href="/supplier/reports?period=day" className="relative mt-5 block text-center" data-testid="revenue-link">
            <div className="inline-flex items-center gap-0.5 text-sm text-white/85">
              {t("Выручка сегодня")}
              <ChevronRight className="size-4" aria-hidden />
            </div>
            <div className="mt-0.5 text-[2.1rem] leading-tight font-bold tracking-tight tabular-nums" data-testid="revenue-today">
              <CountUp value={revenue} />
              <span className="ml-1.5 text-lg font-semibold text-white/85">{t("сум")}</span>
            </div>
            <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/16 px-2.5 py-1 text-xs font-semibold">
              {change !== null ? (
                <>
                  {change >= 0 ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
                  {t("{p}% к вчера", { p: change > 0 ? `+${change}` : change })}
                </>
              ) : (
                t("Получено заказов: {n}", { n: home.ordersToday })
              )}
            </div>
          </Link>
        )}
      </section>

      {s.status === "PENDING" && (
        <Alert tone="warning">{t("Заявка на проверке у администратора платформы. Мы пришлём уведомление, когда её рассмотрят. Пока можно заполнить профиль и добавить сотрудников.")}</Alert>
      )}
      {s.status === "NEEDS_INFO" && (
        <Alert tone="warning">
          <p className="font-medium">{t("Администратор просит дополнить сведения:")}</p>
          <p className="mt-1">{s.moderationComment}</p>
          <p className="mt-2"><Link className="underline" href="/supplier/profile">{t("Исправьте профиль и отправьте заявку снова.")}</Link></p>
        </Alert>
      )}
      {s.status === "REJECTED" && (
        <Alert tone="error">
          <p className="font-medium">{t("Заявка отклонена.")}</p>
          {s.moderationComment && <p className="mt-1">{t("Причина: {reason}", { reason: s.moderationComment })}</p>}
          <p className="mt-2"><SupportLink topic="moderation" className="underline">{t("Написать в поддержку")}</SupportLink></p>
        </Alert>
      )}
      {s.status === "BLOCKED" && (
        <Alert tone="error">
          {t("Компания заблокирована.")} {s.moderationComment && `${t("Причина: {reason}", { reason: s.moderationComment })}. `}{t("Обратитесь к администратору платформы.")}
          <p className="mt-2"><SupportLink topic="blocked" className="underline">{t("Написать в поддержку")}</SupportLink></p>
        </Alert>
      )}
      {canResubmit && (
        <form action={resubmitSupplierAction}>
          <SubmitButton>{t("Отправить заявку на проверку")}</SubmitButton>
        </form>
      )}

      {active && (
        <div className="relative z-10 -mt-14 grid grid-cols-3 gap-2 sm:-mt-12 sm:gap-3" data-testid="home-kpi">
          <Kpi href="/supplier/orders?status=new" label={t("Новые заказы")} value={String(byStatus.PLACED ?? 0)} tone={(byStatus.PLACED ?? 0) > 0 ? "text-red-600" : "text-gray-900"} />
          <Kpi href="/supplier/money?tab=debt" label={t("Долг магазинов")} value={shortMoney(home.debts.owed, t)} tone={home.debts.overdue.amount > 0 ? "text-amber-600" : "text-gray-900"} />
          {s.salesMode === "SELF" ? (
            <Kpi href="/supplier/orders?status=work" label={t("В сборке")} value={String(tileCounts?.work ?? 0)} tone="text-gray-900" />
          ) : (
            <Kpi href="/supplier/cash" label={t("У доставщиков")} value={shortMoney(onHand, t)} tone="text-gray-900" />
          )}
        </div>
      )}


      {/* Поставщики, зарегистрированные до вопроса «Как вы продаёте?», видят его здесь один раз */}
      {!s.salesMode && (
        <Link href="/supplier/profile?part=sales" className="flex items-center gap-3 rounded-2xl bg-surface p-4 ring-2 ring-brand-600/30" data-testid="sales-mode-ask">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white" aria-hidden><Truck className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t("Как вы продаёте?")}</span>
            <span className="block text-sm text-gray-500">{t("Ответьте на один вопрос — уберём из меню разделы, которые вам не нужны")}</span>
          </span>
          <ChevronRight className="size-5 text-gray-400" aria-hidden />
        </Link>
      )}

      {active && todo.length > 0 && (
        <section className="rounded-2xl border-l-4 border-red-500 bg-surface py-3 pr-2 pl-4 shadow-[0_1px_3px_rgb(46_16_101/0.06)] ring-1 ring-gray-200/70" data-testid="todo">
          <h2 className="mb-1 text-base font-bold">{t("Сделать сейчас")}</h2>
          <ul>
            {todo.map((i) => (
              <li key={i.key}>
                <Link href={i.href} className="flex items-center gap-2.5 rounded-lg py-1.5 pr-1 text-[15px] hover:bg-gray-50">
                  <span className={cn("size-3 shrink-0 rounded-full", i.urgent ? "bg-red-500" : "bg-amber-400")} aria-hidden />
                  <span className="flex-1 leading-snug">{t(i.label)}</span>
                  <b className="tabular-nums">{i.count}</b>
                  <ChevronRight className="size-4 text-gray-300" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}


      {active && counts && (
        editTiles ? (
          <section>
            <SectionTitle title={t("Настроить плитки")} />
            <TilesEditor mode={s.salesMode} hidden={ctx.membership.hiddenTiles} />
          </section>
        ) : (
          <HomeTiles groups={groups} badges={tileBadges(tileCounts!)} t={t} />
        )
      )}
    </div>
  );
}

// «1,6 млн» — сумма в маленькой карточке главной, без слова «сум», чтобы влезала в одну строку
function shortMoney(v: number, t: Awaited<ReturnType<typeof getT>>) {
  const f = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(n);
  if (Math.abs(v) >= 1_000_000) return t("{n} млн", { n: f(v / 1_000_000) });
  if (Math.abs(v) >= 1_000) return t("{n} тыс.", { n: f(v / 1_000) });
  return f(v);
}

function initials(name: string) {
  const words = name.replace(/[«»"'()]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !/^(ООО|ЧП|ИП|MChJ|XK|YaTT|OOO)$/i.test(w));
  return (words.slice(0, 2).map((w) => w[0]).join("") || name.slice(0, 2)).toUpperCase();
}

function Kpi({ href, label, value, tone }: { href: string; label: string; value: string; tone: string }) {
  return (
    <Link href={href} className="block rounded-2xl bg-surface px-2 py-3 text-center shadow-[0_4px_16px_-4px_rgb(46_16_101/0.15)] ring-1 ring-gray-200/70">
      <div className="text-[12px] leading-tight text-gray-500">{label}</div>
      <div className={cn("mt-1 text-lg leading-tight font-bold tabular-nums", tone)}>{value}</div>
    </Link>
  );
}

function SectionTitle({ title, href, more }: { title: string; href?: string; more?: string }) {
  return (
    <div className="mb-2.5 flex items-center justify-between px-1">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {href && more && (
        <Link href={href} className={actionLink}>
          {more}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}

// «Сделать сейчас» — что ждёт решения поставщика; каждая строка ведёт прямо на нужный экран
const TODO_HREF: Record<TodoKey, string> = {
  placed: "/supplier/orders?status=new",
  problems: "/supplier/orders?status=problems",
  cancelRequests: "/supplier/orders?status=problems",
  overdueDebts: "/supplier/money?tab=overdue",
  ready: "/supplier/orders?status=ready",
  myDeliveries: "/supplier/delivery",
  replacements: "/supplier/replacements?status=NEW",
  lowStock: "/supplier/catalog?stock=need",
  overdueCommission: "/supplier/commission",
};

function todoList(counts: Record<TodoKey, number>) {
  return todoItems(counts).map((i) => ({ key: i.key, label: TODO_LABEL[i.key], count: i.count, urgent: i.urgent, href: TODO_HREF[i.key] }));
}
