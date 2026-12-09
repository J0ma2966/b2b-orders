import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { requireSupplier } from "@/lib/auth/current";
import { getTerritoryOptions } from "@/lib/territory";
import { scheduleView } from "@/lib/delivery-schedule";
import { getT } from "@/lib/i18n/server";
import { TerritoryForm } from "./form";
import { TerritorySteps } from "./steps";
import { WeekSummary } from "./week-summary";

// Шаг 1: районы, куда поставщик возит. Ниже — итог: расписание по дням недели.
export default async function SupplierTerritoryPage() {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const t = await getT();
  const [territories, view, shopsCovered] = await Promise.all([
    getTerritoryOptions(),
    scheduleView(ctx.supplier.id, t),
    db.shop.count({
      where: {
        isBlocked: false,
        OR: [
          { territory: { supplierTerritories: { some: { supplierId: ctx.supplier.id } } } },
          { territory: { parent: { supplierTerritories: { some: { supplierId: ctx.supplier.id } } } } },
        ],
      },
    }),
  ]);
  const hasPlaces = view.territories.length > 0;
  const split = view.assignments.length > 0;
  const days = view.territories.some((x) => x.weekdays.length > 0);
  return (
    <>
      <PageHeader title="Районы и дни доставки" subtitle={t("Магазинов на этой территории: {n}", { n: shopsCovered })} />
      <TerritorySteps step={1} done={[...(hasPlaces ? [1] : []), ...(split ? [2] : []), ...(days ? [3] : [])]} />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <h2 className="mb-1 text-base font-semibold">{t("Шаг 1. Куда вы возите")}</h2>
          <TerritoryForm territories={territories} selected={view.territories.map((x) => x.territoryId)} />
        </Card>
        {hasPlaces && (
          <Card className="lg:col-span-2">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="text-base font-semibold">{t("Расписание на неделю")}</h2>
              <Link href="/supplier/territory/days" className="text-sm font-medium text-brand-700 hover:underline">{t("Изменить")}</Link>
            </div>
            <WeekSummary view={view} />
            <p className="mt-3 text-sm text-gray-500">
              {view.cutoffHour !== null ? t("Заказы принимаются до {h}:00 — доставка со следующего дня", { h: view.cutoffHour }) : t("Время приёма заказов не задано: можно заказать на сегодня")}
            </p>
            <Link href="/supplier/territory/couriers" className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-50 px-4 text-sm font-semibold text-brand-700 hover:bg-brand-100">
              {t("Разделить районы между доставщиками")}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Card>
        )}
      </div>
    </>
  );
}
