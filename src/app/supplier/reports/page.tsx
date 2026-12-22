import { ExportBar } from "@/components/ui/export-link";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { requireActiveSupplier } from "@/lib/auth/current";
import { salesSeries } from "@/lib/report-core";
import { buildReport, soldPoints } from "@/lib/reports";
import { getT } from "@/lib/i18n/server";
import { Overview, reportPeriod, SimplePeriod, periodWords } from "./parts";

// «Продажи»: сколько продано за день / неделю / месяц, крупные цифры и график
export default async function SupplierSalesReportPage({ searchParams }: PageProps<"/supplier/reports">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { period, range, from, to } = reportPeriod(await searchParams);
  const [report, points] = await Promise.all([buildReport({ ...range, supplierId: ctx.supplier.id }), soldPoints({ supplierId: ctx.supplier.id, ...range })]);
  return (
    <>
      <PageHeader title="Продажи за период" subtitle={periodWords(t, from, to)} />
      <SimplePeriod t={t} base="/supplier/reports" period={period} from={from} to={to} />
      <Overview t={t} report={report} points={salesSeries(points, range.from, range.to).points} />
      <ExportBar href={`/api/export/supplier/sales?period=custom&from=${from}&to=${to}`} />
      {/* Остальные отчёты — по одному нажатию, каждый отдельным экраном */}
      <h2 className="mt-6 mb-2 px-1 text-base font-semibold">{t("Другие отчёты")}</h2>
      <div className="grid gap-2 sm:grid-cols-3" data-testid="other-reports">
        {OTHER.filter((o) => o.href !== "/supplier/reports/couriers" || ctx.supplier.salesMode !== "SELF").map((o) => (
          <Link key={o.href} href={`${o.href}?period=${period}${period === "custom" ? `&from=${from}&to=${to}` : ""}`} className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3.5 ring-1 ring-gray-200 hover:bg-gray-50">
            <span className="flex-1 text-[15px] font-medium">{t(o.label)}</span>
            <ChevronRight className="size-4 text-gray-400" aria-hidden />
          </Link>
        ))}
      </div>
    </>
  );
}

const OTHER = [
  { href: "/supplier/reports/couriers", label: "Кто сколько доставил" },
  { href: "/supplier/reports/shops", label: "Кто сколько купил" },
  { href: "/supplier/reports/products", label: "Что лучше продаётся" },
];
