"use client";

import { useEffect, useState } from "react";
import { Copy, Phone, X } from "lucide-react";
import { formatPhone } from "@/lib/phone";
import { isTelegramWebApp, telegramInitData, telegramPostEvent } from "@/lib/telegram-webapp";
import { sendExportToTelegram } from "@/app/telegram-file-actions";
import { linkTelegramWebApp } from "@/app/telegram-link-action";
import { usePathname } from "next/navigation";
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
  const [call, setCall] = useState<string | null>(null);
  const pathname = usePathname();

  // Вошедший человек открыл сайт из бота — уведомления в этот Telegram включаются сами.
  // Проверяем на каждой странице, пока не получится (вход мог случиться уже внутри Telegram).
  useEffect(() => {
    if (!isTelegramWebApp()) return;
    const init = telegramInitData();
    if (!init) return;
    try {
      if (sessionStorage.getItem("tg-linked") === "1") return;
    } catch {}
    if (/^\/(login|register|start)?$/.test(pathname) || pathname.startsWith("/register")) return;
    linkTelegramWebApp(init)
      .then((done) => {
        if (!done) return;
        try {
          sessionStorage.setItem("tg-linked", "1");
        } catch {}
      })
      .catch(() => null);
  }, [pathname]);

  // Окно Telegram не открывает ссылки tel: — нажатие «Позвонить» молча ничего не делает.
  // Внутри Telegram показываем номер: «Позвонить» открывает телефонный набор через обычный
  // браузер (страница /call), «Скопировать» — на случай, если и это не сработает.
  useEffect(() => {
    if (!isTelegramWebApp()) return;
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.('a[href^="tel:"]') as HTMLAnchorElement | null;
      if (!a) return;
      const phone = decodeURIComponent(a.getAttribute("href")!.slice(4)).replace(/[^\d+]/g, "");
      if (!phone) return;
      e.preventDefault();
      setCall(phone);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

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

  return call ? <CallSheet phone={call} onClose={() => setCall(null)} /> : null;
}

function CallSheet({ phone, onClose }: { phone: string; onClose: () => void }) {
  const t = makeT(parseLocale(document.documentElement.lang) ?? "ru");
  const [copied, setCopied] = useState(false);
  function dial() {
    // web_app_open_link открывает адрес во внешнем браузере телефона, тот набирает номер
    telegramPostEvent("web_app_open_link", { url: `${location.origin}/call?to=${encodeURIComponent(phone)}` });
    onClose();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="fixed inset-0 z-[2100] flex items-end justify-center p-3" data-testid="call-sheet">
      <div className="absolute inset-0 bg-[#17132a]/55" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={t("Позвонить")} className="relative w-full max-w-sm rounded-[1.75rem] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#17132a] shadow-2xl">
        <button type="button" onClick={onClose} aria-label={t("Закрыть")} className="absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-gray-100">
          <X className="size-4" aria-hidden />
        </button>
        <p className="text-sm text-gray-500">{t("Позвонить")}</p>
        <p className="mt-1 text-2xl font-bold tabular-nums select-all">{formatPhone(phone)}</p>
        <div className="mt-4 grid gap-2">
          <button type="button" onClick={dial} className="flex min-h-13 items-center justify-center gap-2 rounded-xl bg-green-600 px-3 py-3 text-lg font-bold text-white" data-testid="call-dial">
            <Phone className="size-5" aria-hidden />
            {t("Позвонить")}
          </button>
          <button type="button" onClick={copy} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gray-100 px-3 py-3 font-semibold">
            <Copy className="size-4" aria-hidden />
            {copied ? t("Номер скопирован") : t("Скопировать номер")}
          </button>
        </div>
        <p className="mt-3 text-xs text-gray-500">{t("Telegram откроет набор номера через браузер телефона.")}</p>
      </div>
    </div>
  );
}
