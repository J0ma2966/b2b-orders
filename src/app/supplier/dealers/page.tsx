import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ButtonLink, Card, EmptyState, PageHeader, cn } from "@/components/ui";
import { requireActiveSupplier } from "@/lib/auth/current";
import { dealerCandidates, dealersOverview, type DealerRow } from "@/lib/dealers";
import { DEBT_OWNER } from "@/lib/dealer-core";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/core";
import { AddDealerForm, DebtOwnerForm } from "./forms";

// Этап 6, пилот: дилеры завода. Сверху — главный выбор «чей долг магазина», ниже — каждый дилер:
// районы, наценка, продажи за месяц, магазины, которые стали брать меньше, деньги (взял / сдал / должен)
export default async function DealersPage() {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const [{ mode, dealers }, candidates] = await Promise.all([dealersOverview(ctx.supplier.id, ctx.supplier.dealerDebt), dealerCandidates(ctx.supplier.id)]);
  const total = (f: (d: DealerRow) => number) => dealers.reduce((s, d) => s + f(d), 0);
  return (
    <>
      <PageHeader title="Дилеры" subtitle="Дилер развозит по своим районам. Магазины в его районах видят и заказывают по цене дилера: цена завода + наценка дилера" />
      <Card className="mb-4">
        <h2 className="font-semibold">{t("Чей долг магазина?")}</h2>
        <p className="mb-3 text-sm text-gray-500">
          {ctx.supplier.dealerDebt ? t("Выбрано: {v}", { v: t(DEBT_OWNER[mode].label) }) : t("Ещё не выбрано — пока считаем как «Долг магазина — заводу»")}
        </p>
        <DebtOwnerForm value={ctx.supplier.dealerDebt} />
      </Card>

      {dealers.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4" data-testid="dealer-totals">
          <Total t={t} label="Дилеров" value={String(dealers.length)} />
          <Total t={t} label="Продажи за месяц" value={t.money(total((d) => d.salesNow))} />
          <Total t={t} label="Стали брать меньше" value={String(total((d) => d.dropped.length))} tone={total((d) => d.dropped.length) ? "text-amber-700" : undefined} />
          <Total t={t} label="Дилеры должны заводу" value={t.money(total((d) => d.money.owes))} tone={total((d) => d.money.owes) ? "text-red-700" : undefined} />
        </div>
      )}

      {dealers.length === 0 ? (
        <EmptyState>{t("Дилеров пока нет. Добавьте дилера ниже.")}</EmptyState>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2" data-testid="dealers">
          {dealers.map((d) => (
            <DealerCard key={d.id} d={d} t={t} />
          ))}
        </div>
      )}

      <Card className="mt-6">
        <h2 className="font-semibold">{t("Добавить дилера")}</h2>
        <p className="mb-3 text-sm text-gray-500">{t("Дилер — доставщик из «Сотрудники и доставщики». Его районы задаются в «Районы и дни доставки»: заказы магазинов этих районов назначаются ему.")}</p>
        <ButtonLink href="/supplier/team?add=dealer" className="mb-3 w-full" data-testid="new-dealer">{t("+ Новый дилер (имя и телефон)")}</ButtonLink>
        {candidates.length === 0 ? (
          <p className="text-sm text-gray-500">{t("Все доставщики уже дилеры.")}</p>
        ) : (
          <>
            <p className="mb-2 text-sm font-semibold text-gray-700">{t("Или сделайте дилером того, кто уже развозит:")}</p>
            <AddDealerForm candidates={candidates} />
          </>
        )}
      </Card>
    </>
  );
}

function Total({ t, label, value, tone }: { t: T; label: string; value: string; tone?: string }) {
  return (
    <Card className="p-3 sm:p-4">
      <div className={cn("text-lg font-bold tabular-nums sm:text-xl", tone)}>{value}</div>
      <div className="text-xs text-gray-500">{t(label)}</div>
    </Card>
  );
}

function DealerCard({ d, t }: { d: DealerRow; t: T }) {
  const change = d.salesBefore > 0 ? Math.round(((d.salesNow - d.salesBefore) / d.salesBefore) * 100) : null;
  return (
    <Link href={`/supplier/dealers/${d.id}`} className="block rounded-2xl bg-surface p-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-gray-200/70 hover:ring-emerald-300" data-testid="dealer-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold">{t.person(d.name)}</div>
          <div className="text-xs text-gray-500">{d.districts.length ? d.districts.join(", ") : t("районы не заданы")}</div>
        </div>
        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">+{d.markup}%</span>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 text-sm">
        <span className="text-gray-500">{t("Продажи за месяц")}</span>
        <b className="tabular-nums">{t.money(d.salesNow)}</b>
        {change !== null && <span className={cn("text-xs font-semibold", change >= 0 ? "text-emerald-700" : "text-red-700")}>{change > 0 ? `+${change}` : change}%</span>}
      </div>
      <div className="mt-1 text-xs text-gray-500">
        {t("Магазинов: {n}", { n: d.shops.length })}
        {d.dropped.length > 0 && <span className="ml-2 font-semibold text-amber-700">· {t("стали брать меньше: {n}", { n: d.dropped.length })}</span>}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center" data-testid="dealer-money">
        <Money label={t("Взял товара")} v={t.money(d.money.taken)} tone="bg-gray-50 text-gray-800" />
        <Money label={t("Сдал денег")} v={t.money(d.money.returned)} tone="bg-emerald-50 text-emerald-800" />
        <Money label={t("Должен")} v={t.money(d.money.owes)} tone={d.money.owes > 0 ? "bg-red-50 text-red-700" : "bg-gray-50 text-gray-500"} />
      </div>
      <div className="mt-3 flex items-center justify-end text-sm font-semibold text-emerald-700">
        {t("Подробнее")} <ChevronRight className="size-4" aria-hidden />
      </div>
    </Link>
  );
}

function Money({ label, v, tone }: { label: string; v: string; tone: string }) {
  return (
    <div className={cn("rounded-xl px-1 py-2", tone)}>
      <div className="text-xs opacity-80">{label}</div>
      <div className="text-[13px] font-bold whitespace-nowrap tabular-nums">{v}</div>
    </div>
  );
}
