import type { SeriesPoint } from "@/lib/report-core";
import { summaryButton } from "@/components/ui";
import type { T } from "@/lib/i18n/core";

// Продажи по дням/месяцам: тонкие столбики одного цвета, подсказка при наведении, таблица под графиком
// Месяц — словом («янв.», в таблице «январь 2027»), день — «22.12»
function monthName(key: string, locale: string, style: "short" | "long") {
  const [y, m] = key.split("-").map(Number);
  const text = new Intl.DateTimeFormat(locale === "uz" ? "uz-Latn-UZ" : "ru-RU", { month: style, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
  return style === "long" ? `${text} ${y}` : text;
}

export function SalesChart({ points, t }: { points: SeriesPoint[]; t: T }) {
  const monthly = points.length > 0 && /^\d{4}-\d{2}$/.test(points[0].key);
  const axis = (p: SeriesPoint) => (monthly ? monthName(p.key, t.locale, "short") : p.label);
  const full = (p: SeriesPoint) => (monthly ? monthName(p.key, t.locale, "long") : t.day(`${p.key}T12:00:00+05:00`));
  const max = Math.max(...points.map((p) => p.value), 0);
  const every = Math.max(1, Math.ceil(points.length / 6));
  return (
    <div data-testid="sales-chart">
      <div className="mb-1 flex justify-between text-xs text-gray-500 tabular-nums">
        <span>{max > 0 ? t.money(max) : ""}</span>
      </div>
      <div className="relative flex h-40 items-end justify-around gap-[2px] border-b border-gray-300" role="img" aria-label={t(monthly ? "Продажи по месяцам" : "Продажи по дням")}>
        {points.map((p) => (
          <div key={p.key} className="group relative flex h-full max-w-10 flex-1 items-end justify-center">
            <div
              className="w-full rounded-t-[4px] bg-brand-500 transition-colors group-hover:bg-brand-700"
              style={{ height: max > 0 && p.value > 0 ? `${Math.max(2, (p.value / max) * 100)}%` : "0" }}
            />
            {/* Подсказка: дата и сумма */}
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-lg bg-gray-900 px-2 py-1 text-xs whitespace-nowrap text-white shadow group-hover:block">
              {full(p)}: <b>{t.money(p.value)}</b>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-around gap-[2px] overflow-hidden text-xs text-gray-500 tabular-nums">
        {points.map((p, i) => (
          <div key={p.key} className="max-w-10 flex-1 overflow-visible text-center whitespace-nowrap">
            {i % every === 0 ? axis(p) : ""}
          </div>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className={`${summaryButton} w-fit`}>{t(monthly ? "Таблица по месяцам" : "Таблица по дням")}</summary>
        <table className="mt-2 w-full max-w-sm text-sm">
          <tbody className="divide-y divide-gray-100">
            {points.filter((p) => p.value > 0).map((p) => (
              <tr key={p.key}>
                <td className="py-1 text-gray-600">{full(p)}</td>
                <td className="py-1 text-right font-medium tabular-nums">{t.money(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
