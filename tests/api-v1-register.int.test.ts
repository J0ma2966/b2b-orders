import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { hashCode } from "@/lib/login-code-core";
import { GET as codeInfo, POST as requestCode } from "@/app/api/v1/auth/register/code/route";
import { POST as registerShop } from "@/app/api/v1/auth/register/shop/route";
import { POST as registerSupplier } from "@/app/api/v1/auth/register/supplier/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { GET as me } from "@/app/api/v1/me/route";

// Мобильное API: регистрация магазина и поставщика (код подтверждения номера, токен, вторая организация)

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-5);
let n = 0;
const newPhone = () => `+99897${tag}${String(n++).padStart(2, "0")}`;
const ENV_KEYS = ["TELEGRAM_LOGIN_BOT_TOKEN", "TELEGRAM_LOGIN_BOT_USERNAME", "TELEGRAM_GATEWAY_TOKEN", "ESKIZ_EMAIL", "ESKIZ_PASSWORD", "SMS_PROVIDER", "DEVSMS_API_TOKEN"];

type Handler = (r: Request, c: never) => Promise<Response>;
async function call(handler: Handler, method: string, url: string, opts: { token?: string; body?: unknown; form?: FormData } = {}) {
  const headers: Record<string, string> = { "user-agent": "test" };
  if (!opts.form) headers["content-type"] = "application/json";
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const req = new Request(`http://localhost/api/v1${url}`, { method, headers, body: opts.form ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)) });
  current.headers = req.headers;
  const res = await handler(req, { params: Promise.resolve({}) } as never);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any };
}

let territoryId = "";
let countryId = "";

// Код регистрации, как будто бот его уже отправил
async function registerCode(phone: string, code = "123456") {
  const rec = await db.loginCode.create({ data: { phone, purpose: "REGISTER", channel: "TELEGRAM", chatId: `8${tag}${n}`, sentAt: new Date(), expiresAt: new Date(Date.now() + 600_000) } });
  await db.loginCode.update({ where: { id: rec.id }, data: { codeHash: hashCode(rec.id, code) } });
}

const shopFields = () => ({ name: `Магазин рег ${tag}`, address: "ул. Регистрации, 1", territoryId, lat: 41.3, lng: 69.2 });
const account = (phone: string, extra: object = {}) => ({ fullName: "Новый Владелец", phone, password: "new-pass-123", locale: "uz", ...extra });

describe.skipIf(!enabled)("API v1: регистрация", () => {
  beforeAll(async () => {
    process.env.UPLOAD_DIR = await mkdtemp(path.join(os.tmpdir(), "api-reg-"));
    countryId = (await db.territory.create({ data: { name: `Страна рег ${tag}`, type: "COUNTRY" } })).id;
    territoryId = (await db.territory.create({ data: { name: `Город рег ${tag}`, type: "CITY", parentId: countryId } })).id;
  });
  afterEach(() => {
    for (const k of ENV_KEYS) delete process.env[k];
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("без настроенного бота код не нужен: магазин и токен сразу", async () => {
    expect((await call(codeInfo, "GET", "/auth/register/code")).body).toEqual({ required: false, telegram: false, sms: false });
    const phone = newPhone();
    const r = await call(registerShop, "POST", "/auth/register/shop", { body: { ...account(phone), ...shopFields() } });
    expect(r.status).toBe(201);
    expect(r.body.token).toBeTruthy();
    expect(r.body.me).toMatchObject({ section: "shop", user: { phone, locale: "uz" } });
    expect(r.body.me.shops[0]).toMatchObject({ id: r.body.shopId, role: "OWNER", status: "NEW", active: true });
    const shop = await db.shop.findUniqueOrThrow({ where: { id: r.body.shopId } });
    expect(shop).toMatchObject({ phone, contactName: "Новый Владелец", territoryId });
    expect(await db.auditLog.count({ where: { entity: "Shop", entityId: shop.id, action: "register" } })).toBe(1);
    expect((await call(me, "GET", "/me", { token: r.body.token })).status).toBe(200);

    // Ответ потерялся, повтор: номер уже занят — приложение входит тем же паролем
    const again = await call(registerShop, "POST", "/auth/register/shop", { body: { ...account(phone), ...shopFields() } });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("phone_taken");
    expect((await call(login, "POST", "/auth/login", { body: { phone, password: "new-pass-123" } })).status).toBe(200);
    expect(await db.shop.count({ where: { members: { some: { user: { phone } } } } })).toBe(1);
  });

  it("проверка полей: учётная запись, магазин, территория", async () => {
    const bad = await call(registerShop, "POST", "/auth/register/shop", { body: { fullName: "", phone: "1", password: "short", ...shopFields() } });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(["fullName", "password", "phone"]);
    const badShop = await call(registerShop, "POST", "/auth/register/shop", { body: { ...account(newPhone()), name: "", lat: 0 } });
    expect(Object.keys(badShop.body.error.fields).sort()).toEqual(["address", "lat", "lng", "name", "territoryId"]);
    const country = await call(registerShop, "POST", "/auth/register/shop", { body: { ...account(newPhone()), ...shopFields(), territoryId: countryId } });
    expect(country.status).toBe(400);
    expect(country.body.error.fields.territoryId).toBeTruthy();
  });

  it("с ботом: нужен код; неверный код не создаёт ничего; верный — привязывает Telegram", async () => {
    process.env.TELEGRAM_LOGIN_BOT_TOKEN = "1:test";
    process.env.TELEGRAM_LOGIN_BOT_USERNAME = "b2b_login_bot";
    expect((await call(codeInfo, "GET", "/auth/register/code")).body).toMatchObject({ required: true, telegram: true });

    const phone = newPhone();
    const sent = await call(requestCode, "POST", "/auth/register/code", { body: { phone } });
    expect(sent.status).toBe(200);
    expect(sent.body.botUrl).toContain("b2b_login_bot");

    const noCode = await call(registerShop, "POST", "/auth/register/shop", { body: { ...account(phone), ...shopFields() } });
    expect(noCode.status).toBe(400);
    expect(noCode.body.error.fields.code).toBeTruthy();

    await registerCode(phone);
    const wrong = await call(registerShop, "POST", "/auth/register/shop", { body: { ...account(phone, { code: "000000" }), ...shopFields() } });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe("invalid_code");
    expect(await db.user.count({ where: { phone } })).toBe(0);

    const form = new FormData();
    for (const [k, v] of Object.entries({ ...account(phone, { code: "123 456" }), ...shopFields() })) form.set(k, String(v));
    form.set("photo", new File([Buffer.from("89504e470d0a1a0a", "hex")], "s.png", { type: "image/png" }));
    const okRes = await call(registerShop, "POST", "/auth/register/shop", { form });
    expect(okRes.status).toBe(201);
    const user = await db.user.findUniqueOrThrow({ where: { phone } });
    expect(user.phoneVerifiedAt).toBeTruthy();
    expect(user.telegramChatId).toBeTruthy();
    expect((await db.shop.findUniqueOrThrow({ where: { id: okRes.body.shopId } })).photoPaths).toHaveLength(1);

    // Код на занятый номер не запрашивается
    const taken = await call(requestCode, "POST", "/auth/register/code", { body: { phone } });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe("phone_taken");
  });

  it("вошедший пользователь добавляет вторую точку и становится поставщиком без кода", async () => {
    process.env.TELEGRAM_LOGIN_BOT_TOKEN = "1:test";
    const user = await db.user.create({ data: { phone: newPhone(), fullName: "Уже есть", passwordHash: await hashPassword("x-password-1") } });
    const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
    const r = await call(registerShop, "POST", "/auth/register/shop", { token, body: shopFields() });
    expect(r.status).toBe(201);
    expect(r.body.token).toBeUndefined();
    expect(r.body.me.shops.find((s: { id: string }) => s.id === r.body.shopId).active).toBe(true);

    const inn = `3${tag}${String(n++).padStart(3, "0")}`.slice(0, 9);
    const supplierBody = {
      legalName: `ООО Рег ${tag}`,
      inn,
      legalAddress: "ул. Юр, 1",
      companyPhone: "90 555-44-33",
      email: "reg@test.uz",
      officeTerritoryId: territoryId,
      officeAddress: "ул. Офис, 2",
      officeLat: 41.3,
      officeLng: 69.2,
      territoryIds: [territoryId],
    };
    const admin = await db.user.create({ data: { phone: newPhone(), fullName: "Админ", passwordHash: "-", isSuperAdmin: true } });
    const s = await call(registerSupplier, "POST", "/auth/register/supplier", { token, body: supplierBody });
    expect(s.status).toBe(201);
    expect(s.body.me.section).toBe("supplier");
    const supplier = await db.supplier.findUniqueOrThrow({ where: { id: s.body.supplierId }, include: { members: true, territories: true } });
    expect(supplier).toMatchObject({ status: "PENDING", displayName: `ООО Рег ${tag}`, phone: "+998905554433" });
    expect(supplier.members[0]).toMatchObject({ userId: user.id, role: "OWNER", delivers: true });
    expect(supplier.territories.map((t) => t.territoryId)).toEqual([territoryId]);
    expect(await db.notification.count({ where: { userId: admin.id, type: "supplier.application", entityId: supplier.id } })).toBe(1);

    const dupInn = await call(registerSupplier, "POST", "/auth/register/supplier", { token, body: supplierBody });
    expect(dupInn.status).toBe(400);
    expect(dupInn.body.error.fields.inn).toBeTruthy();
    const badTerritory = await call(registerSupplier, "POST", "/auth/register/supplier", { token, body: { ...supplierBody, inn: "999888777", territoryIds: ["nope"] } });
    expect(badTerritory.status).toBe(400);
    const none = await call(registerSupplier, "POST", "/auth/register/supplier", { token, body: { ...supplierBody, inn: "999888776", territoryIds: [] } });
    expect(none.body.error.fields.territoryIds).toBeTruthy();
    // ИНН (STIR) необязателен: две компании без ИНН не мешают друг другу (уникален только заполненный)
    const { inn: _skip, ...noInn } = supplierBody; // eslint-disable-line @typescript-eslint/no-unused-vars
    const a1 = await call(registerSupplier, "POST", "/auth/register/supplier", { token, body: noInn });
    const a2 = await call(registerSupplier, "POST", "/auth/register/supplier", { token, body: { ...noInn, inn: "" } });
    expect([a1.status, a2.status]).toEqual([201, 201]);
    expect((await db.supplier.findUniqueOrThrow({ where: { id: a2.body.supplierId } })).inn).toBeNull();
    const badInn = await call(registerSupplier, "POST", "/auth/register/supplier", { token, body: { ...noInn, inn: "123" } });
    expect(badInn.body.error.fields.inn).toBeTruthy();
    await db.user.update({ where: { id: admin.id }, data: { isSuperAdmin: false, status: "BLOCKED" } });
  });

  it("поставщик без входа: multipart с территориями через запятую", async () => {
    const phone = newPhone();
    const form = new FormData();
    const fields = {
      ...account(phone),
      legalName: `ИП Рег ${tag}`,
      inn: `4${tag}${String(n++).padStart(3, "0")}`.slice(0, 9),
      legalAddress: "ул. Юр, 3",
      companyPhone: phone,
      email: "ip@test.uz",
      officeTerritoryId: territoryId,
      officeAddress: "ул. Офис, 3",
      officeLat: 41.3,
      officeLng: 69.2,
      territoryIds: `${territoryId}, ${territoryId}`,
    };
    for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
    const r = await call(registerSupplier, "POST", "/auth/register/supplier", { form });
    expect(r.status).toBe(201);
    expect(r.body.token).toBeTruthy();
    expect(r.body.me).toMatchObject({ section: "supplier", suppliers: [{ id: r.body.supplierId, status: "PENDING", role: "OWNER" }] });
  });
});
