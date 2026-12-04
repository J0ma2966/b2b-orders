import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/current", () => ({ getAuth: async () => null }));

import { db } from "@/lib/db";
import { handleTelegramUpdate } from "@/lib/login-code";
import type { TgUpdate } from "@/lib/login-code-core";
import { sendPush } from "@/lib/push";
import { appBaseUrl, notificationText, webAppUrl } from "@/lib/telegram-app-core";

// Сайт внутри Telegram: кнопка «Открыть OptoLink» в боте входа и уведомления в чат с кнопкой,
// которая открывает нужную страницу. Запросы к Telegram подменены и записываются.

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-5);
let n = 0;
const newPhone = () => `+99896${tag}${String(n++).padStart(2, "0")}`;

type Markup = { inline_keyboard?: { text: string; web_app?: { url: string } }[][]; keyboard?: unknown };
type Sent = { url: string; body: { chat_id?: string; text?: string; parse_mode?: string; reply_markup?: Markup } };
let sent: Sent[] = [];
let fail = false;
const ENV_KEYS = ["TELEGRAM_LOGIN_BOT_TOKEN", "TELEGRAM_LOGIN_BOT_USERNAME", "APP_DOMAIN", "APP_URL"];
const messages = (chatId: string) => sent.filter((s) => s.url.endsWith("/sendMessage") && s.body.chat_id === chatId);
const buttonUrl = (s: Sent | undefined) => s?.body.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url;
const msg = (chatId: string, extra: object): TgUpdate => ({
  message: { chat: { id: Number(chatId), type: "private" }, from: { id: Number(chatId), language_code: "ru" }, ...extra },
});

describe("сайт в Telegram: чистые функции", () => {
  it("адрес сайта берётся из APP_URL или APP_DOMAIN, только https", () => {
    expect(appBaseUrl({ APP_DOMAIN: "optolink.uz" })).toBe("https://optolink.uz");
    expect(appBaseUrl({ APP_DOMAIN: "https://optolink.uz/" })).toBe("https://optolink.uz");
    expect(appBaseUrl({ APP_URL: "https://test.example.uz/", APP_DOMAIN: "optolink.uz" })).toBe("https://test.example.uz");
    expect(appBaseUrl({ APP_URL: "http://localhost:3000" })).toBeNull();
    expect(appBaseUrl({ APP_DOMAIN: "optolink.uz/evil path" })).toBeNull();
    expect(appBaseUrl({})).toBeNull();
  });

  it("кнопка ведёт только на страницы нашего сайта", () => {
    expect(webAppUrl("https://optolink.uz", "/shop/orders/1")).toBe("https://optolink.uz/shop/orders/1");
    expect(webAppUrl("https://optolink.uz", null)).toBe("https://optolink.uz/notifications");
    expect(webAppUrl("https://optolink.uz", "//evil.example")).toBe("https://optolink.uz/notifications");
    expect(webAppUrl("https://optolink.uz", "https://evil.example")).toBe("https://optolink.uz/notifications");
  });

  it("текст уведомления: заголовок жирным, разметка из названий не срабатывает", () => {
    expect(notificationText("Новый заказ", "Магазин <b>«Салом»</b> & Ко")).toBe("<b>Новый заказ</b>\nМагазин &lt;b&gt;«Салом»&lt;/b&gt; &amp; Ко");
    expect(notificationText("Заказ доставлен", null)).toBe("<b>Заказ доставлен</b>");
  });
});

describe.skipIf(!enabled)("сайт в Telegram: бот и уведомления", () => {
  beforeEach(() => {
    sent = [];
    fail = false;
    for (const k of ENV_KEYS) delete process.env[k];
    process.env.TELEGRAM_LOGIN_BOT_TOKEN = "1:test";
    process.env.TELEGRAM_LOGIN_BOT_USERNAME = "optolink_bot";
    process.env.APP_DOMAIN = "optolink.uz";
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      sent.push({ url, body: JSON.parse(String(init.body ?? "{}")) });
      if (fail) return Response.json({ ok: false, description: "Forbidden: bot was blocked by the user" }, { status: 403 });
      return Response.json({ ok: true, result: {} });
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    for (const k of ENV_KEYS) delete process.env[k];
    await db.$disconnect();
  });

  const user = (extra: object = {}) => db.user.create({ data: { phone: newPhone(), passwordHash: "-", fullName: "Телеграм", ...extra } });
  const note = (userId: string, extra: object = {}) =>
    db.notification.create({ data: { userId, type: "order.new", title: "Новый заказ", body: "Заказ №15 на 250 000 сум", link: "/supplier/orders/abc", ...extra } });

  it("кнопка, открывающая сайт, приходит всем: без номера, с незарегистрированным и с подключённым", async () => {
    const chat = `8${tag}1`;
    await handleTelegramUpdate(msg(chat, { text: "/start" }));
    // Сайт открывается и без подключённого номера; просьба поделиться номером — последней
    expect(messages(chat)).toHaveLength(2);
    expect(buttonUrl(messages(chat)[0])).toBe("https://optolink.uz/");
    expect(messages(chat).at(-1)?.body.reply_markup?.keyboard).toBeTruthy();

    // Номер не зарегистрирован — после отказа всё равно кнопка сайта (там можно зарегистрироваться)
    sent = [];
    await handleTelegramUpdate(msg(chat, { contact: { phone_number: "998951112233", user_id: Number(chat) } }));
    expect(messages(chat)[0].body.text).toContain("не зарегистрирован");
    expect(buttonUrl(messages(chat).at(-1))).toBe("https://optolink.uz/");
    expect(messages(chat).at(-1)?.body.text).toContain("зарегистрироваться");

    const u = await user({ locale: "uz" });
    await handleTelegramUpdate(msg(chat, { contact: { phone_number: u.phone.replace(/\D/g, ""), user_id: Number(chat) } }));
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).telegramChatId).toBe(chat);
    // После подключения номера сразу приходит кнопка «Открыть OptoLink» (на языке пользователя)
    const hint = messages(chat).at(-1)!;
    expect(buttonUrl(hint)).toBe("https://optolink.uz/");
    expect(hint.body.reply_markup?.inline_keyboard?.[0][0].text).toContain("OptoLinkni ochish");

    sent = [];
    await handleTelegramUpdate(msg(chat, { text: "/start" }));
    expect(buttonUrl(messages(chat).at(-1))).toBe("https://optolink.uz/");
    sent = [];
    await handleTelegramUpdate(msg(chat, { text: "привет" }));
    expect(buttonUrl(messages(chat).at(-1))).toBe("https://optolink.uz/");
  });

  it("уведомление приходит в чат с кнопкой на нужную страницу", async () => {
    const chat = `8${tag}2`;
    const u = await user({ telegramChatId: chat });
    const nt = await note(u.id);
    await sendPush([nt.id]);
    const m = messages(chat);
    expect(m).toHaveLength(1);
    expect(m[0].body.text).toBe("<b>Новый заказ</b>\nЗаказ №15 на 250 000 сум");
    expect(m[0].body.parse_mode).toBe("HTML");
    expect(buttonUrl(m[0])).toBe("https://optolink.uz/supplier/orders/abc");
  });

  it("не приходит: выключено в профиле, Telegram не подключён, учётная запись заблокирована, адрес сайта не задан", async () => {
    const off = await user({ telegramChatId: `8${tag}3`, telegramNotify: false });
    const none = await user();
    const blocked = await user({ telegramChatId: `8${tag}4`, status: "BLOCKED" });
    const ids = [(await note(off.id)).id, (await note(none.id)).id, (await note(blocked.id)).id];
    await sendPush(ids);
    expect(sent).toHaveLength(0);

    delete process.env.APP_DOMAIN;
    const on = await user({ telegramChatId: `8${tag}5` });
    await sendPush([(await note(on.id)).id]);
    expect(sent).toHaveLength(0);
  });

  it("ошибка Telegram (бота остановили) не мешает остальным уведомлениям", async () => {
    const a = await user({ telegramChatId: `8${tag}6` });
    const b = await user({ telegramChatId: `8${tag}7` });
    fail = true;
    await expect(sendPush([(await note(a.id)).id, (await note(b.id)).id])).resolves.toBeUndefined();
    expect(sent).toHaveLength(2);
  });
});
