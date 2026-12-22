"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";
import { createMap, TASHKENT } from "./leaflet-base";
import type { MapPoint } from "./points-map";

type Translate = (text: string) => string;

// Подпись точки собирается из DOM-узлов (не строкой HTML): названия вводят пользователи
function popup(p: MapPoint, t: Translate) {
  const box = document.createElement("div");
  box.className = "text-sm";
  const title = document.createElement("div");
  title.className = "font-medium";
  title.textContent = t(p.label);
  box.append(title);
  if (p.note) {
    const note = document.createElement("div");
    note.className = "text-gray-600";
    note.textContent = t(p.note);
    box.append(note);
  }
  if (p.href) {
    const link = document.createElement("a");
    link.href = p.href;
    link.className = "map-open";
    link.textContent = t("Открыть карточку");
    box.append(link);
  }
  return box;
}

export default function PointsMapInner({ points, tags = false }: { points: MapPoint[]; tags?: boolean }) {
  const t = useT();
  const node = useRef<HTMLDivElement>(null);
  const latest = useRef<{ points: MapPoint[]; t: Translate }>({ points, t });
  useEffect(() => {
    latest.current = { points, t };
  });

  // Карта и точки создаются заново при каждом показе страницы (см. leaflet-base.ts)
  useEffect(() => {
    const m = createMap(node.current!, TASHKENT, 11);
    const { points: list, t: tr } = latest.current;
    for (const p of list) {
      const mark = L.circleMarker([p.lat, p.lng], { radius: p.size ?? 9, color: "#fff", weight: 2, fillColor: p.color, fillOpacity: 0.95 }).bindPopup(() => popup(p, tr));
      // Подпись у точки — текстом, не HTML (названия вводят пользователи)
      if (tags && p.tag) mark.bindTooltip(p.tag, { permanent: true, direction: "right", offset: [8, 0], className: "map-tag" });
      mark.addTo(m);
    }
    if (list.length === 1) m.setView([list[0].lat, list[0].lng], 14);
    if (list.length > 1) m.fitBounds(list.map((p) => [p.lat, p.lng] as L.LatLngTuple), { padding: [30, 30], maxZoom: 15 });
    return () => {
      m.remove();
    };
  }, [points, tags]);

  return <div ref={node} className="h-96 sm:h-[60vh] sm:min-h-96 w-full rounded-2xl ring-1 ring-gray-300" />;
}
