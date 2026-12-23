"use client";

import dynamic from "next/dynamic";
import { useT } from "@/lib/i18n/client";

export type MapPoint = { lat: number; lng: number; label: string; note?: string; href?: string; color: string; size?: number; tag?: string; num?: number; darkText?: boolean };
// Путь по точкам (маршрут доставщика) — линия своего цвета
export type MapLine = { color: string; points: [number, number][] };

const Inner = dynamic(() => import("./points-map-inner"), {
  ssr: false,
  loading: () => <div className="h-96 sm:h-[60vh] sm:min-h-96 w-full animate-pulse rounded-2xl bg-gray-100" />,
});

// Карта точек (ТЗ п. 71): магазины, офисы, точки доставки.
// tags — подписи у точек на самой карте (короткое название), чтобы не нажимать на каждую.
export function PointsMap({ points, legend, tags = false, lines = [], low = false }: { points: MapPoint[]; legend: { color: string; label: string; count?: number }[]; tags?: boolean; lines?: MapLine[]; low?: boolean }) {
  const t = useT();
  return (
    <div className="space-y-2.5">
      {legend.length > 0 && <div className="flex flex-wrap gap-2 text-sm" data-testid="map-legend">
        {legend.map((l) => (
          <span key={l.label} className="flex items-center gap-2 rounded-xl bg-surface px-3 py-1.5 ring-1 ring-gray-200">
            <span className="inline-block size-4 shrink-0 rounded-full ring-2 ring-white" style={{ background: l.color, boxShadow: `0 0 0 1px ${l.color}` }} />
            <span className="leading-tight">{t(l.label)}</span>
            {l.count !== undefined && <b className="tabular-nums">{l.count}</b>}
          </span>
        ))}
      </div>}
      <Inner points={points} tags={tags} lines={lines} low={low} />
    </div>
  );
}
