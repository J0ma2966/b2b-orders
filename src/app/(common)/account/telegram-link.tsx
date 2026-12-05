"use client";

import { useState, useTransition } from "react";
import { Alert, Badge, Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { setTelegramNotifyAction, telegramAppUnlinkAction, telegramLinkAction, telegramUnlinkAction } from "./telegram-actions";

export function TelegramLinkCard({ linked, notify, notifyAvailable }: { linked: boolean; notify: boolean; notifyAvailable: boolean }) {
  const t = useT();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3 text-sm">
      <p className="text-gray-600">
        {t(notifyAvailable
          ? "Коды для входа и уведомления о заказах будут приходить от нашего бота в Telegram. Кнопка в боте открывает OptoLink прямо в Telegram — удобно на iPhone."
          : "Коды для входа без пароля будут приходить от нашего бота в Telegram.")}
      </p>
      <div>{linked ? <Badge color="green">Подключён</Badge> : <Badge>Не подключён</Badge>}</div>
      {linked && notifyAvailable && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={notify} disabled={pending} onChange={(e) => start(() => setTelegramNotifyAction(e.target.checked))} />
          {t("Присылать уведомления в Telegram")}
        </label>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {url ? (
        <div className="space-y-2">
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-brand-600 px-4 py-2.5 font-medium text-on-brand hover:bg-brand-700">
            {t("Открыть бота в Telegram")}
          </a>
          <p className="text-xs text-gray-500">{t("В боте нажмите «Поделиться номером». Ссылка действует 15 минут.")}</p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant={linked ? "secondary" : "primary"}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await telegramLinkAction();
                setError(r.error ?? null);
                setUrl(r.url ?? null);
              })
            }
          >
            {linked ? "Подключить заново" : "Подключить Telegram"}
          </Button>
          {linked && (
            <Button variant="ghost" className="text-red-600" disabled={pending} onClick={() => start(() => telegramUnlinkAction())}>
              Отключить
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// Отдельный бот программы: OptoLink внутри Telegram и уведомления о заказах и оплатах
export function TelegramAppCard({ linked, notify, url }: { linked: boolean; notify: boolean; url: string }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3 text-sm">
      <p className="text-gray-600">
        {t("Уведомления о заказах и оплатах приходят от нашего бота OptoLink в Telegram. Кнопка «OptoLink» в боте открывает платформу прямо в Telegram — удобно на iPhone.")}
      </p>
      <div>{linked ? <Badge color="green">Подключён</Badge> : <Badge>Не подключён</Badge>}</div>
      {linked && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={notify} disabled={pending} onChange={(e) => start(() => setTelegramNotifyAction(e.target.checked))} />
          {t("Присылать уведомления в Telegram")}
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={
            linked
              ? "inline-flex min-h-11 items-center rounded-xl border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50"
              : "inline-flex min-h-11 items-center rounded-xl bg-brand-600 px-4 py-2.5 font-medium text-on-brand hover:bg-brand-700"
          }
        >
          {t("Открыть бота в Telegram")}
        </a>
        {linked && (
          <Button variant="ghost" className="text-red-600" disabled={pending} onClick={() => start(() => telegramAppUnlinkAction())}>
            Отключить
          </Button>
        )}
      </div>
      {!linked && <p className="text-xs text-gray-500">{t("В боте нажмите «Старт», а если попросит — «Поделиться номером».")}</p>}
    </div>
  );
}
