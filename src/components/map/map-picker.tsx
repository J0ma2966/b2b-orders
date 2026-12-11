"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { currentPosition, LocationError, openTelegramLocationSettings, type LocationAction } from "@/lib/geolocation";
import type { LatLng } from "./map-picker-inner";

const Inner = dynamic(() => import("./map-picker-inner"), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse rounded-lg bg-gray-100 sm:h-80" />,
});

// Ташкент по умолчанию
const DEFAULT_CENTER = { lat: 41.3111, lng: 69.2797 };

// Выбор координат на карте с автоопределением местоположения (ТЗ п. 11).
export function MapPicker({
  latName = "lat",
  lngName = "lng",
  defaultValue,
  error,
}: {
  latName?: string;
  lngName?: string;
  defaultValue?: LatLng | null;
  error?: string;
}) {
  const t = useT();
  const [point, setPoint] = useState<LatLng | null>(defaultValue ?? null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoAction, setGeoAction] = useState<LocationAction | undefined>();
  const [locating, setLocating] = useState(false);

  // В приложении — нативная геолокация с запросом разрешения (src/lib/geolocation.ts)
  async function locate() {
    setLocating(true);
    setGeoError(null);
    setGeoAction(undefined);
    try {
      setPoint(await currentPosition());
    } catch (e) {
      setGeoError(e instanceof LocationError ? e.message : "Не удалось определить местоположение. Отметьте точку на карте вручную.");
      setGeoAction(e instanceof LocationError ? e.action : undefined);
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={locate} disabled={locating}>
          {locating ? t("Определяем…") : t("📍 Моё местоположение")}
        </Button>
        <span className="text-xs text-gray-500">{t("или нажмите на карту в нужном месте")}</span>
      </div>
      <Inner value={point} onChange={setPoint} center={point ?? DEFAULT_CENTER} />
      <input type="hidden" name={latName} value={point?.lat ?? ""} />
      <input type="hidden" name={lngName} value={point?.lng ?? ""} />
      <div className="text-xs text-gray-500">
        {point ? t("Координаты: {lat}, {lng}", { lat: point.lat.toFixed(6), lng: point.lng.toFixed(6) }) : t("Точка не выбрана")}
      </div>
      {(geoError || error) && <div className="text-xs text-red-600">{t(geoError ?? error)}</div>}
      {geoError && geoAction && (
        <div className="flex flex-wrap gap-2">
          {geoAction === "telegram-settings" && (
            <Button type="button" variant="secondary" onClick={openTelegramLocationSettings}>
              {t("Открыть настройки")}
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={locate} disabled={locating}>
            {t("Повторить")}
          </Button>
        </div>
      )}

    </div>
  );
}
