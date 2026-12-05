"use client";

import { useEffect } from "react";
import { isTelegramWebApp, telegramInitData, telegramPostEvent } from "@/lib/telegram-webapp";
import { sendExportToTelegram } from "@/app/telegram-file-actions";
import { showToast } from "@/components/ui/toast";
import { makeT, parseLocale } from "@/lib/i18n/core";

// Сайт открыт кнопкой бота внутри Telegram (Mini App). Сообщаем Telegram, что страница готова,
// раскрываем окно на всю высоту и выключаем закрытие свайпом вниз: иначе на iPhone прокрутка
// списка вверх у края закрывает окно. Чужой скрипт telegram-web-app.js не подключаем — нужны
// только эти события.
//
// Окно Telegram не скачивает файлы: ссылка «Скачать в Excel» там молча ничего не делает.
// Поэтому внутри Telegram нажатие на ссылку выгрузки отправляет файл ботом в чат.
export function TelegramWebApp() {
  useEffect(() => {
    if (!isTelegramWebApp()) return;
    document.documentElement.dataset.telegram = "1";
    telegramPostEvent("web_app_ready");
    telegramPostEvent("web_app_expand");
    telegramPostEvent("web_app_setup_swipe_behavior", { allow_vertical_swipe: false });
    telegramPostEvent("web_app_setup_closing_behavior", { need_confirmation: false });
  }, []);

  useEffect(() => {
    if (!isTelegramWebApp()) return;
    const busy = new Set<string>();

    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.("a[download]") as HTMLAnchorElement | null;
      if (!a) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || !url.pathname.startsWith("/api/export/")) return;
      e.preventDefault();
      // Компонент стоит вне выбора языка: язык берём у страницы (его ставит I18nProvider)
      const t = makeT(parseLocale(document.documentElement.lang) ?? "ru");
      const href = url.pathname + url.search;
      if (busy.has(href)) return;
      busy.add(href);
      a.setAttribute("aria-busy", "true");
      a.style.opacity = "0.5";
      sendExportToTelegram(href, telegramInitData())
        .then((r) => {
          if (r.ok) showToast({ title: t("Файл отправлен в чат с ботом"), body: t("Откройте чат OptoLink в Telegram — файл там."), tone: "success" });
          else showToast({ title: t("Файл не отправлен"), body: r.error, tone: "info" });
        })
        .catch(() => showToast({ title: t("Файл не отправлен"), body: t("Проверьте интернет и попробуйте ещё раз."), tone: "info" }))
        .finally(() => {
          busy.delete(href);
          a.removeAttribute("aria-busy");
          a.style.opacity = "";
        });
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
