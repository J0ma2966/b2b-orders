import { ExportLink } from "@/components/ui/export-link";
import { PageHeader } from "@/components/ui";
import { requireActiveSupplier } from "@/lib/auth/current";
import { salesSeries } from "@/lib/report-core";
import { buildReport, soldPoints } from "@/lib/reports";
import { getT } from "@/lib/i18n/server";
import { Overview, reportPeriod, SimplePeriod } from "./parts";

// «Продажи»: сколько продано за день / неделю / месяц, крупные цифры и график
export default async function SupplierSalesReportPage({ searchParams }: PageProps<"/supplier/reports">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { period, range, from, to } = reportPeriod(await searchParams);
  const [report, points] = await Promise.all([buildReport({ ...range, supplierId: ctx.supplier.id }), soldPoints({ supplierId: ctx.supplier.id, ...range })]);
  return (
    <>
      <PageHeader title="Продажи" subtitle={`${from} — ${to}`} actions={<ExportLink href={`/api/export/supplier/report?period=custom&from=${from}&to=${to}`} />} />
      <SimplePeriod t={t} base="/supplier/reports" period={period} from={from} to={to} />
      <Overview t={t} report={report} points={salesSeries(points, range.from, range.to).points} />
    </>
  );
}
