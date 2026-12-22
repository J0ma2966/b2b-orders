import type { SeriesPoint } from "@/lib/report-core";
import { summaryButton } from "@/components/ui";
import type { T } from "@/lib/i18n/core";

// Продажи по дням/месяцам: тонкие столбики одного цвета, подсказка при наведении, таблица под графиком
export function SalesChart({ points, t }: { points: SeriesPoint[]; t: T }) {
  const max = Math.max(...points.map((p) => p.value), 0);
  const every = Math.max(1, Math.ceil(points.length / 8));
  return (
    <div data-testid="sales-chart">
      <div className="mb-1 flex justify-between text-[11px] text-gray-500 tabular-nums">
        <span>{max > 0 ? t.money(max) : ""}</span>
      </div>
      <div className="relative flex h-40 items-end justify-around gap-[2px] border-b border-gray-300" role="img" aria-label={t("Продажи по дням")}>
        {points.map((p) => (
          <div key={p.key} className="group relative flex h-full max-w-10 flex-1 items-end justify-center">
            <div
              className="w-full rounded-t-[4px] bg-brand-500 transition-colors group-hover:bg-brand-700"
              style={{ height: max > 0 && p.value > 0 ? `${Math.max(2, (p.value / max) * 100)}%` : "0" }}
            />
            {/* Подсказка: дата и сумма */}
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-lg bg-gray-900 px-2 py-1 text-xs whitespace-nowrap text-white shadow group-hover:block">
              {p.label}: <b>{t.money(p.value)}</b>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-around gap-[2px] text-[10px] text-gray-500 tabular-nums">
        {points.map((p, i) => (
          <div key={p.key} className="max-w-10 flex-1 overflow-visible text-center whitespace-nowrap">
            {i % every === 0 ? p.label : ""}
          </div>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className={`${summaryButton} w-fit`}>{t("Таблица")}</summary>
        <table className="mt-2 w-full max-w-sm text-sm">
          <tbody className="divide-y divide-gray-100">
            {points.filter((p) => p.value > 0).map((p) => (
              <tr key={p.key}>
                <td className="py-1 text-gray-600">{p.label}</td>
                <td className="py-1 text-right font-medium tabular-nums">{t.money(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
