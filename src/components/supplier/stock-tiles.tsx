import { formatQty } from "@/lib/catalog";
import type { T } from "@/lib/i18n/core";
import { cn } from "@/components/ui";

// Три остатка единицы товара разными цветами, чтобы различать с первого взгляда:
// доступно — зелёный (кончилось — красный, меньше порога — жёлтый),
// на складе (физически) — фиолетовый, в резерве (уже в заказах) — голубой.
export function availTone(avail: number, threshold: unknown) {
  if (avail <= 0) return "bg-red-50 text-red-700 ring-red-200";
  if (threshold !== null && threshold !== undefined && avail < Number(threshold)) return "bg-amber-50 text-amber-800 ring-amber-200";
  return "bg-emerald-50 text-emerald-700 ring-emerald-200";
}

export function StockTiles({ physical, reserved, threshold, t, big = false }: {
  physical: unknown;
  reserved: unknown;
  threshold?: unknown;
  t: T;
  big?: boolean;
}) {
  const avail = Number(physical) - Number(reserved);
  const tiles = [
    { label: t("Доступно"), hint: t("можно продать"), qty: avail, tone: availTone(avail, threshold ?? null) },
    { label: t("На складе"), hint: t("всего физически"), qty: Number(physical), tone: "bg-brand-50 text-brand-700 ring-brand-100" },
    { label: t("Резерв"), hint: t("в заказах"), qty: Number(reserved), tone: "bg-sky-50 text-sky-700 ring-sky-200" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {tiles.map((x) => (
        <div key={x.label} className={cn("min-w-0 rounded-xl px-2 ring-1", big ? "py-3" : "py-2", x.tone)}>
          <div className={cn("truncate font-medium", big ? "text-xs" : "text-[11px]")}>{x.label}</div>
          <div className={cn("font-bold tabular-nums leading-tight", big ? "text-2xl" : "text-lg")}>{formatQty(x.qty)}</div>
          {big && <div className="truncate text-[11px] opacity-75">{x.hint}</div>}
        </div>
      ))}
    </div>
  );
}
