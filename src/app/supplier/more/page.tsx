import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { db } from "@/lib/db";
import { requireSupplier } from "@/lib/auth/current";
import { logoutAction } from "@/app/(auth)/actions";
import { getT } from "@/lib/i18n/server";
import { formatPhone } from "@/lib/phone";
import { SUPPLIER_ROLE_LABEL } from "@/lib/statuses";
import { supplierBadges } from "@/lib/nav-badges";
import { SUPPLIER_GROUPS, SUPPLIER_NAV } from "../nav";
import { SALES_MODES } from "@/lib/sales-mode";
import { SupplierSwitcher } from "../switcher";

const row = "flex min-h-12 items-center gap-3 px-4 py-2.5 text-[15px] hover:bg-brand-50/40";

// «Настройки» — пятая группа меню поставщика: компания, сотрудники, «Как вы продаёте?», режим доставки и личные настройки
export default async function SupplierMorePage() {
  const [ctx, t] = await Promise.all([requireSupplier(["OWNER", "ADMIN"]), getT()]);
  const me = ctx.membership;
  const active = ctx.supplier.status === "ACTIVE";
  const [mine, badges] = await Promise.all([
    me.delivers && active
      ? db.order.count({ where: { supplierId: ctx.supplier.id, courierId: ctx.auth.user.id, status: { in: ["ASSIGNED", "IN_TRANSIT"] } } })
      : 0,
    supplierBadges(ctx.auth.user.id, ctx.supplier.id, {
      active,
      delivers: me.delivers,
      allHrefs: SUPPLIER_NAV.map((i) => i.href),
      mobileHrefs: [],
      overflowHref: "/supplier/more",
    }),
  ]);
  // Настройки компании — разделы группы «Настройки», кроме этой страницы и личных (они ниже, в «Мой профиль»)
  const companyItems = SUPPLIER_GROUPS.find((g) => g.key === "settings")!.items.filter((i) => i.href.startsWith("/supplier/") && i.href !== "/supplier/more");
  const mode = SALES_MODES.find((m) => m.value === ctx.supplier.salesMode);
  return (
    <>
      <PageHeader title="Настройки" />
      <div className="stagger space-y-4">
        <Card className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-on-brand" aria-hidden><Icon emoji="🏢" className="size-5" /></span>
          <div className="min-w-0">
            <div className="truncate font-semibold">{ctx.supplier.displayName}</div>
            <div className="truncate text-sm text-gray-500">
              {ctx.auth.user.fullName} · {t(SUPPLIER_ROLE_LABEL[me.role])} · {formatPhone(ctx.auth.user.phone)}
            </div>
          </div>
        </Card>
        {/* Работает у нескольких поставщиков — переключатель (на компьютере он в шапке) */}
        {ctx.memberships.length > 1 && <SupplierSwitcher />}

        {/* С доставщиками или дилерами карточка «Сам развожу» не нужна — только если режим уже включён */}
        {active && (me.delivers || !["COURIERS", "DEALERS"].includes(ctx.supplier.salesMode ?? "")) && (me.delivers ? (
          <Link href="/courier" className="flex items-center gap-3 rounded-xl bg-brand-600 p-4 text-on-brand shadow-sm" data-testid="delivery-mode">
            <span className="text-2xl" aria-hidden>🚚</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t("Режим доставки")}</span>
              <span className="block text-sm opacity-85">{t("Маршрут, приёмка по QR, оплата, работа без сети")}</span>
            </span>
            {mine > 0 && <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-sm font-bold text-brand-700">{mine}</span>}
          </Link>
        ) : (
          <Link href="/supplier/delivery" className="flex items-center gap-3 rounded-xl bg-surface p-4 ring-1 ring-gray-200">
            <span className="text-2xl" aria-hidden>🚚</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t("Сам развожу заказы")}</span>
              <span className="block text-sm text-gray-500">{t("Включите, чтобы доставлять заказы из этого же приложения")}</span>
            </span>
            <span className="text-gray-400" aria-hidden>›</span>
          </Link>
        ))}

        <section>
          <h2 className="mb-1.5 px-1 text-xs font-medium tracking-wide text-gray-500 uppercase">{t("Компания")}</h2>
          <Card className="divide-y divide-gray-100 overflow-hidden p-0!">
            {companyItems.map((i) => (
              <Link key={i.href} href={i.href} className={row}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700" aria-hidden><Icon emoji={i.icon} className="size-[18px]" /></span>
                <span className="flex-1">{t(i.label)}</span>
                {(badges.side[i.href] ?? 0) > 0 && (
                  <span className="min-w-5 rounded-full bg-red-600 px-1.5 text-center text-[11px] leading-5 font-bold text-white" data-testid="nav-badge">
                    {badges.side[i.href] > 99 ? "99+" : badges.side[i.href]}
                  </span>
                )}
                <ChevronRight className="size-4 text-gray-300" aria-hidden />
              </Link>
            ))}
            <Link href="/supplier/profile#sales-mode" className={row} data-testid="sales-mode-link">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700" aria-hidden><Icon emoji="🚚" className="size-[18px]" /></span>
              <span className="min-w-0 flex-1">
                <span className="block">{t("Как вы продаёте?")}</span>
                <span className="block truncate text-sm text-gray-500">{mode ? t(mode.label) : t("Не выбрано — видны все разделы")}</span>
              </span>
              <ChevronRight className="size-4 text-gray-300" aria-hidden />
            </Link>
          </Card>
        </section>

        <section>
          <h2 className="mb-1.5 px-1 text-xs font-medium tracking-wide text-gray-500 uppercase">{t("Мой профиль")}</h2>
          <Card className="divide-y divide-gray-100 overflow-hidden p-0!">
            <Link href="/account" className={row}><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600" aria-hidden><Icon emoji="👤" className="size-[18px]" /></span><span className="flex-1">{t("Профиль, пароль, уведомления")}</span><span className="text-gray-400" aria-hidden>›</span></Link>
            <Link href="/notifications" className={row}><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600" aria-hidden><Icon emoji="🔔" className="size-[18px]" /></span><span className="flex-1">{t("Уведомления")}</span><span className="text-gray-400" aria-hidden>›</span></Link>
            <Link href="/privacy" className={row}><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600" aria-hidden><Icon emoji="🔒" className="size-[18px]" /></span><span className="flex-1">{t("Политика конфиденциальности")}</span><span className="text-gray-400" aria-hidden>›</span></Link>
            <form action={logoutAction}>
              <button className={`${row} w-full text-left text-red-600`}><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600" aria-hidden><Icon emoji="⏻" className="size-[18px]" /></span><span className="flex-1">{t("Выйти")}</span></button>
            </form>
          </Card>
        </section>
      </div>
    </>
  );
}
