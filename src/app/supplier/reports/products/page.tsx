import { PageHeader } from "@/components/ui";
import { ExportBar } from "@/components/ui/export-link";
import { requireActiveSupplier } from "@/lib/auth/current";
import { buildReport } from "@/lib/reports";
import { getT } from "@/lib/i18n/server";
import { AmountList, reportPeriod, SimplePeriod, periodWords } from "../parts";

// «Отчёт по товарам»: что продаётся лучше всего за период — сумма и количество
export default async function SupplierProductsReportPage({ searchParams }: PageProps<"/supplier/reports/products">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { period, range, from, to } = reportPeriod(await searchParams);
  const report = await buildReport({ ...range, supplierId: ctx.supplier.id });
  return (
    <>
      <PageHeader title="Что лучше продаётся" subtitle={periodWords(t, from, to)} />
      <SimplePeriod t={t} base="/supplier/reports/products" period={period} from={from} to={to} />
      <AmountList t={t} rows={report.sales.byProduct} qty={(r) => t("продано: {n}", { n: r.qty ?? 0 })} testId="products-report" />
      <ExportBar href={`/api/export/supplier/products-report?period=custom&from=${from}&to=${to}`} />
    </>
  );
}
