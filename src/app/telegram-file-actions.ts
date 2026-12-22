"use server";

import { requireAuth } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { XLSX_MIME } from "@/lib/exports";
import { siteExportSheets } from "@/lib/site-export";
import { exportFileName } from "@/lib/report-export";
import { buildXlsx } from "@/lib/xlsx";
import { appBotConfigured, appBotUrl, sendAppBotDocument } from "@/lib/telegram-app-bot";
import { verifyInitData } from "@/lib/telegram-initdata";
import { exportPathParts, sanitizeDocName } from "@/lib/telegram-file-core";

// Сайт открыт внутри Telegram (Mini App): встроенное окно не скачивает файлы и не печатает.
// Поэтому файл присылает бот программы в чат с человеком.

export type SendFileResult = { ok: true } | { ok: false; error: string; botUrl?: string | null };

const MAX_HTML = 3 * 1024 * 1024;
const recent = new Map<string, number[]>();

// Не больше 10 файлов в минуту на человека — защита от случайных многократных нажатий
function throttled(userId: string) {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 10) return true;
  list.push(now);
  recent.set(userId, list);
  return false;
}

async function deliver(file: { name: string; bytes: Uint8Array; type: string }, initData: string | undefined, caption: string): Promise<SendFileResult> {
  const t = await getT();
  const auth = await requireAuth();
  if (!appBotConfigured()) return { ok: false, error: t("Бот OptoLink не настроен. Откройте сайт в браузере, чтобы скачать файл.") };
  if (throttled(auth.realUser.id)) return { ok: false, error: t("Слишком часто. Подождите минуту.") };
  // Кому слать: тому Telegram, в котором сейчас открыт сайт (подпись Telegram проверена),
  // иначе — чату, подключённому к аккаунту в профиле
  const viewer = verifyInitData(initData ?? "", process.env.TELEGRAM_APP_BOT_TOKEN?.trim() ?? "");
  const chats = [...new Set([viewer, auth.realUser.telegramAppChatId].filter((c): c is string => !!c))];
  for (const chatId of chats) {
    try {
      await sendAppBotDocument(chatId, file, caption);
      return { ok: true };
    } catch (e) {
      console.warn("[telegram-file]", e instanceof Error ? e.message : String(e));
    }
  }
  return {
    ok: false,
    error: t("Не удалось отправить файл. Нажмите «Старт» в боте OptoLink и попробуйте ещё раз."),
    botUrl: await appBotUrl().catch(() => null),
  };
}

// Выгрузка в Excel: href — та же ссылка, что у «Скачать в Excel» (/api/export/…)
export async function sendExportToTelegram(href: string, initData?: string): Promise<SendFileResult> {
  const parts = exportPathParts(href);
  const t = await getT();
  if (!parts) return { ok: false, error: t("Этот файл нельзя отправить в чат.") };
  const sheets = await siteExportSheets(parts.scope, parts.kind, parts.params);
  if (!sheets) return { ok: false, error: t("Этот файл нельзя отправить в чат.") };
  return deliver({ name: exportFileName(parts.kind, parts.params, t), bytes: buildXlsx(sheets), type: XLSX_MIME }, initData, "OptoLink");
}

// Документ для печати (чек, накладная, лист сборки): страница целиком одним HTML-файлом —
// открывается в любом браузере, оттуда печать или «Сохранить как PDF»
export async function sendDocumentToTelegram(name: string, html: string, initData?: string): Promise<SendFileResult> {
  const t = await getT();
  if (typeof html !== "string" || !html || html.length > MAX_HTML) return { ok: false, error: t("Этот файл нельзя отправить в чат.") };
  return deliver(
    { name: `${sanitizeDocName(name)}.html`, bytes: new TextEncoder().encode(html), type: "text/html" },
    initData,
    t("Откройте файл в браузере — там можно распечатать или сохранить в PDF."),
  );
}
