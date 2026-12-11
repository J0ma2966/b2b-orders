"use client";

import { Capacitor } from "@capacitor/core";
import { isTelegramWebApp, telegramPostEvent, telegramRequest, telegramVersionAtLeast } from "@/lib/telegram-webapp";

export type Position = { lat: number; lng: number };

// Что можно предложить человеку рядом с ошибкой: «Открыть настройки» Telegram или «Повторить»
export type LocationAction = "telegram-settings" | "retry";

// Текст ошибки — ключ словаря (переводится там, где показывается)
export class LocationError extends Error {
  constructor(
    message: string,
    readonly action?: LocationAction,
  ) {
    super(message);
  }
}

const FAILED = "Не удалось определить местоположение. Отметьте точку на карте вручную.";
// Страница не может сама включить GPS: это делает только человек (или системный диалог в приложении)
const GPS_OFF = "Включите определение местоположения (GPS) на телефоне: потяните шторку сверху и нажмите «Местоположение». Затем нажмите «Повторить».";
const APP_DENIED = "Нет доступа к местоположению. Разрешите его приложению в настройках телефона.";
const TG_DENIED = "Telegram не получил доступ к местоположению. Нажмите «Открыть настройки» и разрешите доступ для OptoLink.";
const TG_PHONE_DENIED =
  "Нет доступа к местоположению. Разрешите его Telegram в настройках телефона: Настройки → Приложения → Telegram → Разрешения → Местоположение. Затем нажмите «Повторить».";
const BROWSER_DENIED = "Нет доступа к местоположению. Разрешите его сайту в настройках браузера.";

// Текущее местоположение.
// • В приложении — нативно через @capacitor/geolocation: системный запрос разрешения, а если
//   геолокация выключена, Android сам предлагает её включить (диалог Google «Включить местоположение»).
// • Внутри Telegram (Mini App) — через LocationManager Telegram (Bot API 8.0+): Telegram спрашивает
//   разрешение для бота и сам запрашивает у телефона доступ для приложения Telegram.
// • В браузере — navigator.geolocation (только HTTPS или localhost).
export async function currentPosition(): Promise<Position> {
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Geolocation")) return nativePosition();
  if (isTelegramWebApp()) {
    const tg = await telegramPosition();
    if (tg) return tg;
    return browserPosition(true);
  }
  return browserPosition(false);
}

// Открыть настройки доступа к местоположению для бота внутри Telegram
export function openTelegramLocationSettings() {
  telegramPostEvent("web_app_open_location_settings");
}

async function nativePosition(): Promise<Position> {
  const { Geolocation } = await import("@capacitor/geolocation");
  // На Android проверка разрешения падает с «выключено», если геолокация выключена в шторке:
  // тогда сразу просим координаты — плагин покажет системный диалог включения местоположения
  let perm = await Geolocation.checkPermissions().catch(() => null);
  if (perm && perm.location !== "granted" && perm.coarseLocation !== "granted") {
    perm = await Geolocation.requestPermissions({ permissions: ["location", "coarseLocation"] }).catch(() => null);
    if (perm && perm.location !== "granted" && perm.coarseLocation !== "granted") throw new LocationError(APP_DENIED);
  }
  try {
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    const code = String(err?.code ?? "");
    // OS-PLUG-GLOC-0003 — разрешение не дали; 0007/0009/0017 — геолокация выключена
    // или человек отказался её включать в системном диалоге; 0010 — не успели за отведённое время
    if (code.endsWith("0003")) throw new LocationError(APP_DENIED);
    if (/000[79]$|0017$/.test(code) || /disabled|not enabled|turned off|services/i.test(String(err?.message))) {
      throw new LocationError(GPS_OFF, "retry");
    }
    if (code.endsWith("0010")) throw new LocationError(GPS_OFF, "retry");
    throw new LocationError(FAILED, "retry");
  }
}

type TgChecked = { available?: boolean; access_requested?: boolean; access_granted?: boolean };
type TgLocation = { available?: boolean; latitude?: number; longitude?: number };

// null — LocationManager недоступен (старый Telegram, Telegram Web): тогда пробуем браузерную геолокацию
async function telegramPosition(): Promise<Position | null> {
  if (!telegramVersionAtLeast("8.0")) return null;
  const checked = await telegramRequest<TgChecked>("web_app_check_location", {}, "location_checked", 3000);
  if (!checked || !checked.available) return null;
  // Человек уже отказал боту в доступе: повторно Telegram не спросит, нужно включить в настройках
  if (checked.access_requested && !checked.access_granted) throw new LocationError(TG_DENIED, "telegram-settings");
  // Ждём долго: Telegram показывает свой вопрос, затем Android/iOS спрашивает разрешение для Telegram
  const loc = await telegramRequest<TgLocation>("web_app_request_location", {}, "location_requested", 60000);
  if (!loc) return null;
  if (loc.available && typeof loc.latitude === "number" && typeof loc.longitude === "number") {
    return { lat: loc.latitude, lng: loc.longitude };
  }
  // Координат нет: либо отказали в доступе, либо на телефоне выключен GPS
  const after = await telegramRequest<TgChecked>("web_app_check_location", {}, "location_checked", 3000);
  if (after && after.access_requested && !after.access_granted) throw new LocationError(TG_DENIED, "telegram-settings");
  throw new LocationError(GPS_OFF, "retry");
}

function browserPosition(inTelegram: boolean): Promise<Position> {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return Promise.reject(new LocationError("Определение местоположения работает только по HTTPS. Отметьте точку на карте вручную."));
  }
  if (!navigator.geolocation) return Promise.reject(new LocationError("Браузер не поддерживает определение местоположения"));
  const once = (enableHighAccuracy: boolean, timeout: number) =>
    new Promise<Position>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        reject,
        { enableHighAccuracy, timeout, maximumAge: 60000 },
      ),
    );
  // Сначала точно (GPS), не вышло — приблизительно (по сети): так место находится и без спутников
  return once(true, 15000)
    .catch((err: GeolocationPositionError) => (err.code === err.PERMISSION_DENIED ? Promise.reject(err) : once(false, 10000)))
    .catch((err: GeolocationPositionError) => {
      if (err?.code === err?.PERMISSION_DENIED) throw new LocationError(inTelegram ? TG_PHONE_DENIED : BROWSER_DENIED, inTelegram ? "retry" : undefined);
      throw new LocationError(GPS_OFF, "retry");
    });
}
