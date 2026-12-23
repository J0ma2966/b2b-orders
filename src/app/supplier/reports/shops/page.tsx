import { Card, PageHeader } from "@/components/ui";
import { ExportBar } from "@/components/ui/export-link";
import { requireActiveSupplier } from "@/lib/auth/current";
import { buildReport } from "@/lib/reports";
import { droppedShops } from "@/lib/dealer-core";
import { getT } from "@/lib/i18n/server";
import { AmountList, reportPeriod, SimplePeriod, periodWords } from "../parts";

// «Отчёт по магазинам»: кто сколько купил за период и кто стал брать меньше, чем в прошлый такой же период
export default async function SupplierShopsReportPage({ searchParams }: PageProps<"/supplier/reports/shops">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { period, range, from, to } = reportPeriod(await searchParams);
  const len = range.to.getTime() - range.from.getTime();
  const [now, before] = await Promise.all([
    buildReport({ ...range, supplierId: ctx.supplier.id }),
    buildReport({ from: new Date(range.from.getTime() - len), to: range.from, supplierId: ctx.supplier.id }),
  ]);
  const nowBy = new Map(now.sales.byShop.map((s) => [s.key, s.amount]));
  const dropped = droppedShops(before.sales.byShop.map((s) => ({ name: s.key, before: s.amount, now: nowBy.get(s.key) ?? 0 })));
  return (
    <>
      <PageHeader title="Кто сколько купил" subtitle={periodWords(t, from, to)} />
      <SimplePeriod t={t} base="/supplier/reports/shops" period={period} from={from} to={to} />
      <div className="space-y-4">
        {dropped.length > 0 && (
          <Card className="ring-amber-200" data-testid="dropped-shops">
            <h2 className="font-semibold text-amber-800">{t("Стали брать меньше")}</h2>
            <p className="mb-2 text-xs text-gray-500">{t("Купили меньше половины того, что в прошлый такой же период")}</p>
            <ul className="divide-y divide-gray-100 text-sm">
              {dropped.map((s) => (
                <li key={s.name} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">{s.name}</span>
                  <span className="shrink-0 text-right tabular-nums">
                    <b className="text-amber-700">{t.money(s.now)}</b>
                    <span className="block text-xs text-gray-500">{t("было {sum}", { sum: t.money(s.before) })}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <AmountList t={t} rows={now.sales.byShop} qty={(r) => t("заказов {n}", { n: r.count ?? 0 })} testId="shops-report" />
      </div>
      <ExportBar href={`/api/export/supplier/shops-report?period=custom&from=${from}&to=${to}`} />
    </>
  );
}
