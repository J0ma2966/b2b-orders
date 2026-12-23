import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Сайт внутри Telegram не скачивает файлы — их присылает бот программы (sendDocument).
// База и вход подменены: проверяем, кому и что уходит в Telegram.

const auth = { realUser: { id: "u1", telegramAppChatId: null as string | null } };
vi.mock("@/lib/auth/current", () => ({ requireAuth: async () => auth }));
vi.mock("@/lib/i18n/server", async () => {
  const { makeT } = await import("@/lib/i18n/core");
  return { getT: async () => makeT("ru") };
});
vi.mock("@/lib/db", () => ({ db: { user: { updateMany: async () => ({ count: 0 }) } } }));
const exportCalls: [string, string, string][] = [];
vi.mock("@/lib/site-export", () => ({
  siteExportSheets: async (scope: string, kind: string, sp: URLSearchParams) => {
    exportCalls.push([scope, kind, sp.toString()]);
    return kind === "orders" ? [{ name: "Заказы", rows: [["№"], [1]] }] : null;
  },
}));

import { verifyInitData } from "@/lib/telegram-initdata";
import { exportPathParts, sanitizeDocName } from "@/lib/telegram-file-core";
import { sendDocumentToTelegram, sendExportToTelegram } from "@/app/telegram-file-actions";

const TOKEN = "2:app";

function signed(fields: Record<string, string>, token = TOKEN) {
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}
const now = Math.floor(Date.now() / 1000);
const initFor = (id: number, authDate = now) => signed({ auth_date: String(authDate), query_id: "AAE", user: JSON.stringify({ id, first_name: "Ali" }) });

describe("Telegram: проверка initData", () => {
  it("принимает подпись бота и отдаёт ID пользователя", () => {
    expect(verifyInitData(initFor(777), TOKEN)).toBe("777");
  });
  it("отклоняет чужой токен, подмену, старые данные и мусор", () => {
    expect(verifyInitData(initFor(777), "1:login")).toBeNull();
    expect(verifyInitData(initFor(777).replace("777", "778"), TOKEN)).toBeNull();
    expect(verifyInitData(initFor(777, now - 2 * 86400), TOKEN)).toBeNull();
    expect(verifyInitData("", TOKEN)).toBeNull();
    expect(verifyInitData("hash=zz&user=1", TOKEN)).toBeNull();
    expect(verifyInitData(initFor(777), "")).toBeNull();
  });
});

describe("Telegram: ссылки и имена файлов", () => {
  it("берёт только наши ссылки выгрузки", () => {
    expect(exportPathParts("/api/export/supplier/orders?status=new")).toMatchObject({ scope: "supplier", kind: "orders" });
    expect(exportPathParts("/api/export/supplier/orders?status=new")?.params.get("status")).toBe("new");
    expect(exportPathParts("https://evil.com/api/export/supplier/orders")).toBeNull();
    expect(exportPathParts("//evil.com/api/export/a/b")).toBeNull();
    expect(exportPathParts("/api/v1/me")).toBeNull();
    expect(exportPathParts("/api/export/../v1/me")).toBeNull();
  });
  it("чистит имя документа", () => {
    expect(sanitizeDocName("НАКЛАДНАЯ №1079 от 05.12.2026")).toBe("НАКЛАДНАЯ -1079 от 05.12.2026");
    expect(sanitizeDocName("../../etc/passwd")).toBe("etc-passwd");
    expect(sanitizeDocName("")).toBe("document");
  });
});

type Sent = { url: string; chatId: string; name: string; type: string; caption: string | null };
let sent: Sent[] = [];
let failChats = new Set<string>();

describe("Telegram: бот присылает файл в чат", () => {
  beforeEach(() => {
    sent = [];
    failChats = new Set();
    exportCalls.length = 0;
    auth.realUser = { id: `u${Math.random()}`, telegramAppChatId: null };
    process.env.TELEGRAM_APP_BOT_TOKEN = TOKEN;
    process.env.TELEGRAM_APP_BOT_USERNAME = "OptoLink_bot";
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const form = init.body as FormData;
      const chatId = String(form.get("chat_id"));
      const doc = form.get("document") as File;
      sent.push({ url, chatId, name: doc.name, type: doc.type, caption: form.get("caption") as string | null });
      if (failChats.has(chatId)) return Response.json({ ok: false, description: "Forbidden: bot can't initiate conversation with a user" }, { status: 403 });
      return Response.json({ ok: true, result: {} });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.TELEGRAM_APP_BOT_TOKEN;
    delete process.env.TELEGRAM_APP_BOT_USERNAME;
  });

  it("Excel уходит тому, кто открыл сайт в Telegram", async () => {
    const r = await sendExportToTelegram("/api/export/supplier/orders?status=all", initFor(555));
    expect(r).toEqual({ ok: true });
    expect(exportCalls).toEqual([["supplier", "orders", "status=all"]]);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toContain("/bot2:app/sendDocument");
    expect(sent[0].chatId).toBe("555");
    expect(sent[0].name).toMatch(/^Заказы_\d{2}\.\d{2}\.\d{4}\.xlsx$/);
  });

  it("без подписи Telegram — в подключённый чат; не вышло — в следующий", async () => {
    auth.realUser.telegramAppChatId = "900";
    expect(await sendExportToTelegram("/api/export/supplier/orders", "")).toEqual({ ok: true });
    expect(sent.map((s) => s.chatId)).toEqual(["900"]);

    sent = [];
    failChats.add("555");
    expect(await sendExportToTelegram("/api/export/supplier/orders", initFor(555))).toEqual({ ok: true });
    expect(sent.map((s) => s.chatId)).toEqual(["555", "900"]);
  });

  it("некуда слать — понятная ошибка и ссылка на бот", async () => {
    const r = await sendExportToTelegram("/api/export/supplier/orders", "");
    expect(r).toMatchObject({ ok: false, botUrl: "https://t.me/OptoLink_bot" });
    expect(sent).toHaveLength(0);
  });

  it("чужие ссылки и неизвестные выгрузки не отправляет", async () => {
    expect((await sendExportToTelegram("/api/v1/me", initFor(555))).ok).toBe(false);
    expect((await sendExportToTelegram("/api/export/supplier/unknown", initFor(555))).ok).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("бот не настроен — подсказка открыть в браузере", async () => {
    delete process.env.TELEGRAM_APP_BOT_TOKEN;
    const r = await sendExportToTelegram("/api/export/supplier/orders", initFor(555));
    expect(r.ok).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("документ для печати уходит HTML-файлом", async () => {
    const r = await sendDocumentToTelegram("ЧЕК к заказу №5", "<!DOCTYPE html><html><body>чек</body></html>", initFor(555));
    expect(r).toEqual({ ok: true });
    expect(sent[0]).toMatchObject({ chatId: "555", name: "ЧЕК к заказу -5.html", type: "text/html" });
    expect(sent[0].caption).toContain("PDF");
    expect((await sendDocumentToTelegram("x", "a".repeat(4 * 1024 * 1024), initFor(555))).ok).toBe(false);
  });

  it("не больше 10 файлов в минуту", async () => {
    for (let i = 0; i < 10; i++) expect((await sendExportToTelegram("/api/export/supplier/orders", initFor(555))).ok).toBe(true);
    expect(await sendExportToTelegram("/api/export/supplier/orders", initFor(555))).toMatchObject({ ok: false, error: "Слишком часто. Подождите минуту." });
  });
});
