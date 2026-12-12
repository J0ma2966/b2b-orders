import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/current", () => ({ getAuth: async () => null }));

import { db } from "@/lib/db";
import { handleTelegramUpdate } from "@/lib/login-code";
import type { TgUpdate } from "@/lib/login-code-core";
import { sendPush } from "@/lib/push";
import { handleAppBotUpdate } from "@/lib/telegram-app-bot";
import { chatIsGone } from "@/lib/telegram-app-core";

// Отдельный бот программы: сайт в Telegram и уведомления идут через него, бот входа — только коды.
// Запросы к Telegram подменены: по токену в адресе видно, какой бот отправил сообщение.

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-5);
let n = 0;
const newPhone = () => `+99897${tag}${String(n++).padStart(2, "0")}`;

type Markup = { inline_keyboard?: { text: string; url?: string; web_app?: { url: string } }[][]; keyboard?: unknown };
type Sent = { url: string; body: { chat_id?: string; text?: string; reply_markup?: Markup } };
let sent: Sent[] = [];
let fail = false;
// Отказывает только бот программы (человек ни разу не нажимал в нём «Старт»)
let failApp = false;
const ENV_KEYS = ["TELEGRAM_LOGIN_BOT_TOKEN", "TELEGRAM_LOGIN_BOT_USERNAME", "TELEGRAM_APP_BOT_TOKEN", "TELEGRAM_APP_BOT_USERNAME", "APP_DOMAIN", "APP_URL"];
const LOGIN = "/bot1:login/";
const APP = "/bot2:app/";
const from = (bot: string, chatId: string) => sent.filter((s) => s.url.includes(bot) && s.url.endsWith("/sendMessage") && s.body.chat_id === chatId);
const button = (s: Sent | undefined) => s?.body.reply_markup?.inline_keyboard?.[0]?.[0];
const msg = (chatId: string, extra: object): TgUpdate => ({
  message: { chat: { id: Number(chatId), type: "private" }, from: { id: Number(chatId), language_code: "ru" }, ...extra },
});

describe("бот программы: чистые функции", () => {
  it("остановленный чат узнаём по ответу Telegram", () => {
    expect(chatIsGone("Telegram sendMessage: 403 Forbidden: bot was blocked by the user")).toBe(true);
    expect(chatIsGone("Telegram sendMessage: 400 Bad Request: chat not found")).toBe(true);
    expect(chatIsGone("Telegram sendMessage: 429 Too Many Requests")).toBe(false);
    expect(chatIsGone("The operation was aborted due to timeout")).toBe(false);
  });
});

describe.skipIf(!enabled)("бот программы: подключение и уведомления", () => {
  beforeEach(() => {
    sent = [];
    fail = false;
    failApp = false;
    for (const k of ENV_KEYS) delete process.env[k];
    process.env.TELEGRAM_LOGIN_BOT_TOKEN = "1:login";
    process.env.TELEGRAM_LOGIN_BOT_USERNAME = "optolink_kod_bot";
    process.env.TELEGRAM_APP_BOT_TOKEN = "2:app";
    process.env.TELEGRAM_APP_BOT_USERNAME = "optolink_app_bot";
    process.env.APP_DOMAIN = "optolink.uz";
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      sent.push({ url, body: JSON.parse(String(init.body ?? "{}")) });
      if (fail || (failApp && url.includes(APP))) return Response.json({ ok: false, description: "Forbidden: bot was blocked by the user" }, { status: 403 });
      return Response.json({ ok: true, result: {} });
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    for (const k of ENV_KEYS) delete process.env[k];
    await db.$disconnect();
  });

  const user = (extra: object = {}) => db.user.create({ data: { phone: newPhone(), passwordHash: "-", fullName: "Бот программы", ...extra } });
  const note = (userId: string) =>
    db.notification.create({ data: { userId, type: "order.new", title: "Новый заказ", body: "Заказ №7", link: "/supplier/orders/x" } });
  const get = (id: string) => db.user.findUniqueOrThrow({ where: { id } });

  it("«Старт» от Telegram, уже подтвердившего номер в боте входа, подключает сразу", async () => {
    const chat = `7${tag}1`;
    const u = await user({ telegramChatId: chat });
    await handleAppBotUpdate(msg(chat, { text: "/start" }));
    expect((await get(u.id)).telegramAppChatId).toBe(chat);
    const out = from(APP, chat);
    expect(out[0].body.text).toContain("Готово");
    expect(button(out.at(-1))?.web_app?.url).toBe("https://optolink.uz/");
    expect(from(LOGIN, chat)).toHaveLength(0);
  });

  it("новый человек: просят номер; чужой контакт не принимается; свой — подключает", async () => {
    const chat = `7${tag}2`;
    const u = await user();
    await handleAppBotUpdate(msg(chat, { text: "/start" }));
    expect(from(APP, chat).at(-2)?.body.reply_markup?.keyboard).toBeTruthy();
    // Кнопка, открывающая сайт, — сразу, ещё до подключения номера
    expect(button(from(APP, chat).at(-1))?.web_app?.url).toBe("https://optolink.uz/");
    expect((await get(u.id)).telegramAppChatId).toBeNull();

    await handleAppBotUpdate(msg(chat, { contact: { phone_number: u.phone.replace(/\D/g, ""), user_id: 1 } }));
    expect((await get(u.id)).telegramAppChatId).toBeNull();

    await handleAppBotUpdate(msg(chat, { contact: { phone_number: u.phone.replace(/\D/g, ""), user_id: Number(chat) } }));
    const after = await get(u.id);
    expect(after.telegramAppChatId).toBe(chat);
    // Бот входа при этом не подключается: коды по-прежнему через него и его «Поделиться номером»
    expect(after.telegramChatId).toBeNull();
  });

  it("незарегистрированный номер не подключается", async () => {
    const chat = `7${tag}3`;
    await handleAppBotUpdate(msg(chat, { contact: { phone_number: "998970000001", user_id: Number(chat) } }));
    expect(from(APP, chat).at(-2)?.body.text).toContain("не зарегистрирован");
    expect(button(from(APP, chat).at(-1))?.web_app?.url).toBe("https://optolink.uz/");
    expect(await db.user.count({ where: { telegramAppChatId: chat } })).toBe(0);
  });

  it("уведомления идут через бот программы, не через бот входа", async () => {
    const chat = `7${tag}4`;
    const both = await user({ telegramChatId: chat, telegramAppChatId: chat });
    const loginOnly = await user({ telegramChatId: `7${tag}5` });
    await sendPush([(await note(both.id)).id, (await note(loginOnly.id)).id]);
    expect(from(APP, chat)).toHaveLength(1);
    expect(button(from(APP, chat)[0])?.web_app?.url).toBe("https://optolink.uz/supplier/orders/x");
    expect(sent.filter((s) => s.url.includes(LOGIN))).toHaveLength(0);
  });

  it("подключён только бот входа: уведомление идёт ботом программы по тому же ID, и чат запоминается", async () => {
    const chat = `7${tag}8`;
    const u = await user({ telegramChatId: chat });
    await sendPush([(await note(u.id)).id]);
    expect(from(APP, chat)).toHaveLength(1);
    expect(from(LOGIN, chat)).toHaveLength(0);
    expect((await get(u.id)).telegramAppChatId).toBe(chat);
  });

  it("бот программы человеку писать не может — уведомление приходит ботом входа с кнопкой «Перейти в бот»", async () => {
    const chat = `7${tag}9`;
    const u = await user({ telegramChatId: chat });
    failApp = true;
    await sendPush([(await note(u.id)).id]);
    const out = from(LOGIN, chat);
    expect(out).toHaveLength(1);
    expect(out[0].body.text).toContain("Новый заказ");
    expect(out[0].body.text).toContain("@optolink_app_bot");
    expect(button(out[0])?.url).toBe("https://t.me/optolink_app_bot");
    expect((await get(u.id)).telegramAppChatId).toBeNull();
  });

  it("уведомление, созданное в ещё не зафиксированной транзакции, не теряется", async () => {
    const chat = `6${tag}1`;
    const u = await user({ telegramAppChatId: chat });
    const id = "pending-" + tag;
    // Строки пока нет — её id возвращается как «не найдено», чтобы попробовать позже
    expect(await sendPush([id])).toEqual([id]);
    const n = await db.notification.create({ data: { id, userId: u.id, type: "order.new", title: "Новый заказ", link: "/supplier/orders/x" } });
    expect(await sendPush([n.id])).toEqual([]);
    expect(from(APP, chat)).toHaveLength(1);
  });

  it("бота остановили: при ошибке отправки и по событию my_chat_member чат отвязывается", async () => {
    const a = await user({ telegramAppChatId: `7${tag}6` });
    fail = true;
    await sendPush([(await note(a.id)).id]);
    expect((await get(a.id)).telegramAppChatId).toBeNull();

    fail = false;
    const chat = `7${tag}7`;
    const b = await user({ telegramAppChatId: chat });
    await handleAppBotUpdate({ my_chat_member: { chat: { id: Number(chat), type: "private" }, new_chat_member: { status: "kicked" } } });
    expect((await get(b.id)).telegramAppChatId).toBeNull();
  });

  it("бот входа после подключения номера ведёт в бот программы, а не открывает сайт", async () => {
    const chat = `7${tag}8`;
    const u = await user();
    await handleTelegramUpdate(msg(chat, { contact: { phone_number: u.phone.replace(/\D/g, ""), user_id: Number(chat) } }));
    expect((await get(u.id)).telegramChatId).toBe(chat);
    const last = from(LOGIN, chat).at(-1);
    expect(last?.body.text).toContain("@optolink_app_bot");
    expect(button(last)?.url).toBe("https://t.me/optolink_app_bot");
    expect(button(last)?.web_app).toBeUndefined();
  });
});
