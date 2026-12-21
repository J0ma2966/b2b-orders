import Link from "next/link";
import { AlertTriangle, Boxes, ChevronRight, MapPin, Package, TrendingDown, TrendingUp, Truck, Warehouse } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, Badge, Card, cn } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { CountUp } from "@/components/ui/count-up";
import { requireSupplier } from "@/lib/auth/current";
import { SUPPLIER_ROLE_LABEL, SUPPLIER_STATUS_COLOR, SUPPLIER_STATUS_LABEL, supplierTransition } from "@/lib/statuses";
import { resubmitSupplierAction } from "./actions";
import { SupportLink } from "@/components/support-link";
import { getT } from "@/lib/i18n/server";
import { supplierHomeData, supplierTodoCounts, todoItems, TODO_LABEL, type TodoKey } from "@/lib/supplier-home";
import { supplierGroups } from "./nav";
import { tileBadges } from "./tiles";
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
  const { byStatus, inWork, revenue, change } = home;
  const counts = active ? await supplierTodoCounts(s.id, ctx.membership.delivers ? ctx.auth.user.id : null) : null;
  const todo = counts ? todoList(counts) : [];
  const groups = supplierGroups(s.salesMode);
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
          <div className="relative mt-6 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm text-white/80">{t("Выручка сегодня")}</div>
              <div className="mt-0.5 text-[2rem] leading-tight font-bold tracking-tight tabular-nums" data-testid="revenue-today">
                <CountUp value={revenue} />
                <span className="ml-1.5 text-base font-semibold text-white/80">{t("сум")}</span>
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
            </div>
            <svg className="hidden shrink-0 opacity-90 min-[360px]:block" width="112" height="44" viewBox="0 0 120 44" aria-hidden>
              <path d="M2 36 L18 30 L34 33 L50 22 L66 26 L82 14 L98 18 L118 6 L118 44 L2 44Z" fill="white" opacity=".14" />
              <path className="spark-line" d="M2 36 L18 30 L34 33 L50 22 L66 26 L82 14 L98 18 L118 6" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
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
        <div className="relative z-10 -mt-14 grid grid-cols-3 gap-2 sm:-mt-12 sm:gap-3">
          <Kpi href="/supplier/orders?status=new" icon={<Package className="size-4" />} n={byStatus.PLACED ?? 0} label={t("Новые заказы")} hot={(byStatus.PLACED ?? 0) > 0} />
          <Kpi href="/supplier/orders?status=work" icon={<Boxes className="size-4" />} n={inWork} label={t("В работе")} />
          <Kpi href="/supplier/orders?status=ready" icon={<Truck className="size-4" />} n={byStatus.READY ?? 0} label={t("Ждут доставщика")} />
        </div>
      )}

      {/* Поставщики, зарегистрированные до вопроса «Как вы продаёте?», видят его здесь один раз */}
      {!s.salesMode && (
        <Link href="/supplier/profile#sales-mode" className="flex items-center gap-3 rounded-2xl bg-surface p-4 ring-2 ring-brand-600/30" data-testid="sales-mode-ask">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white" aria-hidden><Truck className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t("Как вы продаёте?")}</span>
            <span className="block text-sm text-gray-500">{t("Ответьте на один вопрос — уберём из меню разделы, которые вам не нужны")}</span>
          </span>
          <ChevronRight className="size-5 text-gray-400" aria-hidden />
        </Link>
      )}

      {active && (
        <section>
          <SectionTitle title={t("Сделать сейчас")} />
          <Card className="p-0 sm:p-0" data-testid="todo">
            {todo.length === 0 ? (
              <p className="px-4 py-4 text-sm text-gray-500">{t("Срочных дел нет")}</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {todo.map((i) => (
                  <li key={i.href}>
                    <Link href={i.href} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-brand-50/50">
                      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", i.tone)}>{i.icon}</span>
                      <span className="flex-1 leading-snug">{t(i.label)}</span>
                      <span className={i.urgent ? "rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-600" : "rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-700"}>{i.count}</span>
                      <ChevronRight className="size-4 text-gray-300" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      )}

      {active && counts && (
        editTiles ? (
          <section>
            <SectionTitle title={t("Настроить плитки")} />
            <TilesEditor groups={groups.filter((g) => g.key !== "today")} hidden={ctx.membership.hiddenTiles} />
          </section>
        ) : (
          <HomeTiles groups={groups} badges={tileBadges(counts)} hidden={ctx.membership.hiddenTiles} t={t} />
        )
      )}
    </div>
  );
}

function initials(name: string) {
  const words = name.replace(/[«»"'()]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !/^(ООО|ЧП|ИП|MChJ|XK|YaTT|OOO)$/i.test(w));
  return (words.slice(0, 2).map((w) => w[0]).join("") || name.slice(0, 2)).toUpperCase();
}

function Kpi({ href, icon, n, label, hot }: { href: string; icon: ReactNode; n: number; label: string; hot?: boolean }) {
  return (
    <Link href={href} className="block rounded-2xl bg-surface p-3 shadow-[0_4px_16px_-4px_rgb(46_16_101/0.12)] ring-1 ring-gray-200/70">
      <span className="mb-2 grid size-7 place-items-center rounded-lg bg-brand-50 text-brand-600" aria-hidden>{icon}</span>
      <div className={cn("text-2xl leading-tight font-bold tabular-nums", hot && "text-brand-600")}>{n}</div>
      <div className="mt-0.5 min-h-[2lh] text-[11.5px] leading-tight text-gray-500">{label}</div>
    </Link>
  );
}

function SectionTitle({ title, href, more }: { title: string; href?: string; more?: string }) {
  return (
    <div className="mb-2.5 flex items-center justify-between px-1">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {href && more && (
        <Link href={href} className="inline-flex items-center gap-0.5 text-sm font-semibold text-brand-600">
          {more}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}

const ICON = "size-[18px]";

// П1: «Сделать сейчас» — что ждёт решения поставщика, со ссылками
function todoList(counts: Record<TodoKey, number>) {
  const violet = "bg-brand-50 text-brand-600";
  const red = "bg-red-50 text-red-600";
  const look: Record<TodoKey, { href: string; icon: ReactNode; tone: string }> = {
    placed: { href: "/supplier/orders?status=new", icon: <Package className={ICON} />, tone: violet },
    problems: { href: "/supplier/orders?status=problems", icon: <AlertTriangle className={ICON} />, tone: red },
    cancelRequests: { href: "/supplier/orders?status=problems", icon: <AlertTriangle className={ICON} />, tone: red },
    overdueDebts: { href: "/supplier/shops?status=overdue", icon: <AlertTriangle className={ICON} />, tone: red },
    ready: { href: "/supplier/orders?status=ready", icon: <Truck className={ICON} />, tone: "bg-sky-50 text-sky-700" },
    myDeliveries: { href: "/courier", icon: <MapPin className={ICON} />, tone: violet },
    replacements: { href: "/supplier/replacements?status=NEW", icon: <Package className={ICON} />, tone: violet },
    lowStock: { href: "/supplier/catalog?stock=low", icon: <Warehouse className={ICON} />, tone: "bg-amber-50 text-amber-700" },
    overdueCommission: { href: "/supplier/commission", icon: <AlertTriangle className={ICON} />, tone: red },
  };
  return todoItems(counts).map((i) => ({ label: TODO_LABEL[i.key], count: i.count, urgent: i.urgent, ...look[i.key] }));
}
