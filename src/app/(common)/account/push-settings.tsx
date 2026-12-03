"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { isNativeApp } from "@/lib/native";
import { registerNativePush, type NativePushConfig } from "@/components/native/native-push";
import { savePushSubscriptionAction, setPushEnabledAction } from "./push-actions";
import { SW_URL } from "@/components/sw-register";
import { isTelegramWebApp } from "@/lib/telegram-webapp";

function keyToBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const noSubscribe = () => () => {};

// Push управляется отдельно; уведомления в колокольчике сохраняются всегда (ТЗ п. 57)
export function PushSettings({ enabled, devices, publicKey, native }: { enabled: boolean; devices: number; publicKey: string | null; native: NativePushConfig }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  // Внутри Telegram push браузера недоступен — уведомления приходят сообщениями от бота
  const inTelegram = useSyncExternalStore(noSubscribe, isTelegramWebApp, () => false);

  if (inTelegram) {
    return <p className="text-sm text-gray-600">{t("Вы открыли OptoLink в Telegram: уведомления приходят сообщениями от нашего бота. Включить или выключить их можно в разделе «Telegram» ниже.")}</p>;
  }

  async function subscribe() {
    setMessage(null);
    // Мобильное приложение: системные уведомления Android / iOS
    if (isNativeApp()) {
      const error = await registerNativePush(native, true).catch(() => "Не удалось включить push");
      if (!error && !enabled) await setPushEnabledAction(true);
      return setMessage(error ?? "Push включён на этом устройстве");
    }
    if (!publicKey) return setMessage("Push не настроен на сервере");
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setMessage("Браузер не поддерживает push. На iPhone добавьте приложение на главный экран.");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setMessage("Уведомления запрещены в настройках браузера");
    const reg = await navigator.serviceWorker.register(SW_URL);
    await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
    const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    const r = await savePushSubscriptionAction(json);
    setMessage(r.error ?? "Push включён на этом устройстве");
  }

  return (
    <div className="space-y-3 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={enabled} disabled={pending} onChange={(e) => start(() => setPushEnabledAction(e.target.checked))} />
        {t("Присылать push-уведомления")}
      </label>
      <p className="text-gray-500">{t("Устройств с push: {n}. Уведомления в колокольчике сохраняются независимо от этой настройки.", { n: devices })}</p>
      <Button type="button" variant="secondary" disabled={pending} onClick={() => start(subscribe)}>{t("🔔 Включить push на этом устройстве")}</Button>
      {message && <p className="text-gray-700">{t(message)}</p>}

    </div>
  );
}
