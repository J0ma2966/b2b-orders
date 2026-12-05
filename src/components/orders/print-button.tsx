"use client";

import { useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/client";
import { printPage } from "@/lib/native";
import { isTelegramWebApp, telegramInitData } from "@/lib/telegram-webapp";
import { sendDocumentToTelegram } from "@/app/telegram-file-actions";
import { showToast } from "@/components/ui/toast";

const noSubscribe = () => () => {};

// Документ одним HTML-файлом: стили страницы внутри, без скриптов и кнопок
function snapshotHtml() {
  const css: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) css.push(rule.cssText);
    } catch {}
  }
  const root = document.documentElement.cloneNode(true) as HTMLElement;
  root.querySelectorAll('script, link, style, noscript, iframe, [data-no-export], [class~="print:hidden"]').forEach((n) => n.remove());
  const head = root.querySelector("head") ?? root.insertBefore(document.createElement("head"), root.firstChild);
  const style = document.createElement("style");
  style.textContent = css.join("\n");
  head.prepend(style);
  const meta = document.createElement("meta");
  meta.setAttribute("charset", "utf-8");
  head.prepend(meta);
  return "<!DOCTYPE html>\n" + root.outerHTML;
}

export function PrintBar({ back }: { back: string }) {
  const t = useT();
  const telegram = useSyncExternalStore(noSubscribe, isTelegramWebApp, () => false);
  const [sending, setSending] = useState(false);

  // Внутри Telegram печать не работает: бот присылает документ файлом в чат
  async function send() {
    setSending(true);
    try {
      const name = document.querySelector("h1")?.textContent?.trim() || document.title || "document";
      const r = await sendDocumentToTelegram(name, snapshotHtml(), telegramInitData());
      if (r.ok) showToast({ title: t("Файл отправлен в чат с ботом"), body: t("Откройте файл в браузере — там можно распечатать или сохранить в PDF."), tone: "success" });
      else showToast({ title: t("Файл не отправлен"), body: r.error, tone: "info" });
    } catch {
      showToast({ title: t("Файл не отправлен"), body: t("Проверьте интернет и попробуйте ещё раз."), tone: "info" });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mb-4 flex justify-between print:hidden" data-no-export>
      <button type="button" onClick={() => history.length > 1 ? history.back() : (location.href = back)} className="text-brand-600">{t("← Назад")}</button>
      {telegram ? (
        <button type="button" onClick={send} disabled={sending} className="rounded-lg bg-brand-600 px-4 py-2 text-on-brand disabled:opacity-50">{t("Отправить в чат")}</button>
      ) : (
        <button type="button" onClick={() => printPage()} className="rounded-lg bg-brand-600 px-4 py-2 text-on-brand">{t("Печать / PDF")}</button>
      )}
    </div>
  );
}
