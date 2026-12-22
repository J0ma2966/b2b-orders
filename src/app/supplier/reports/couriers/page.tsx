import { PageHeader } from "@/components/ui";
import { ExportBar } from "@/components/ui/export-link";
import { requireActiveSupplier } from "@/lib/auth/current";
import { supplierDeliveries } from "@/lib/reports";
import { getT } from "@/lib/i18n/server";
import { Couriers, Deliveries, reportPeriod, SimplePeriod, periodWords } from "../parts";

// «Отчёт по доставщикам»: карточка на каждого — сколько доставил, на какую сумму, сколько денег принял.
// Нажатие на карточку — история его заказов: когда заказан, когда доставлен.
export default async function SupplierCouriersReportPage({ searchParams }: PageProps<"/supplier/reports/couriers">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const { period, range, from, to } = reportPeriod(sp);
  const courierId = typeof sp.courier === "string" ? sp.courier : "";
  const allTime = sp.all === "1" && !!courierId;
  const base = "/supplier/reports/couriers";
  const href = (p: Record<string, string>) => `${base}?${new URLSearchParams({ period, ...(period === "custom" && { from, to }), ...p })}`;
  const all = await supplierDeliveries({ supplierId: ctx.supplier.id, from: range.from, to: range.to });
  return (
    <>
      <PageHeader title="Кто сколько доставил" subtitle={allTime ? t("За всё время") : periodWords(t, from, to)} />
      <SimplePeriod t={t} base={base} period={period} from={from} to={to} keep={courierId ? { courier: courierId } : {}} />
      {courierId ? (
        <Deliveries
          t={t}
          rows={allTime ? await supplierDeliveries({ supplierId: ctx.supplier.id, from: null, to: null, courierId }) : all.filter((r) => r.courierId === courierId)}
          couriers={all}
          courierId={courierId}
          allTime={allTime}
          href={href}
        />
      ) : (
        <Couriers t={t} rows={all} href={href} />
      )}
      <ExportBar href={`/api/export/supplier/couriers?${new URLSearchParams({ period: "custom", from, to, ...(courierId && { courier: courierId }), ...(allTime && { all: "1" }) })}`} />
    </>
  );
}
