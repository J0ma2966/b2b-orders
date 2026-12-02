import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/current", () => ({ getAuth: async () => null }));

import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { hashCode } from "@/lib/login-code-core";
import { openapi } from "@/lib/api/openapi";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as verifyCode } from "@/app/api/v1/auth/code/verify/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { GET as me } from "@/app/api/v1/me/route";
import { PUT as setContext } from "@/app/api/v1/me/context/route";
import { POST as changePassword } from "@/app/api/v1/me/password/route";
import { DELETE as deleteDevice, POST as saveDevice } from "@/app/api/v1/devices/route";

// Мобильное API, шаг 1: вход по токену, профиль, смена пароля, push-токены

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-5);
let n = 0;
const newPhone = () => `+99895${tag}${String(n++).padStart(2, "0")}`;
const PASSWORD = "secret-pass-1";

function req(method: string, url: string, opts: { token?: string; body?: unknown; lang?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-real-ip": `10.9.${tag.slice(0, 2)}.${n}` };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.lang) headers["accept-language"] = opts.lang;
  return new Request(`http://localhost/api/v1${url}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}
const call = async (handler: (r: Request, c: unknown) => Promise<Response>, r: Request) => {
  const res = await handler(r, {});
  return { status: res.status, body: await res.json() };
};

async function newUser(extra: { mustChangePassword?: boolean } = {}) {
  const phone = newPhone();
  const user = await db.user.create({ data: { phone, fullName: "API тест", passwordHash: await hashPassword(PASSWORD), ...extra } });
  return { phone, user };
}

async function loginToken(phone: string) {
  const r = await call(login, req("POST", "/auth/login", { body: { phone, password: PASSWORD } }));
  expect(r.status).toBe(200);
  return r.body.token as string;
}

describe.skipIf(!enabled)("API v1: вход и профиль", () => {
  afterAll(async () => {
    const phones = { startsWith: `+99895${tag}` };
    await db.loginCode.deleteMany({ where: { phone: phones } });
    await db.loginAttempt.deleteMany({ where: { phone: phones } });
    await db.shop.deleteMany({ where: { phone: phones } });
    await db.user.deleteMany({ where: { phone: phones } });
    await db.$disconnect();
  });

  it("вход по паролю выдаёт токен и профиль; /me работает с этим токеном", async () => {
    const { phone, user } = await newUser();
    const r = await call(login, req("POST", "/auth/login", { body: { phone: phone.slice(4), password: PASSWORD, locale: "uz" } }));
    expect(r.status).toBe(200);
    expect(r.body.tokenType).toBe("Bearer");
    expect(r.body.token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(r.body.me.user).toMatchObject({ id: user.id, phone, locale: "uz" });
    expect(r.body.me.section).toBe("none");
    expect(r.body.me.user).not.toHaveProperty("passwordHash");

    const m = await call(me, req("GET", "/me", { token: r.body.token }));
    expect(m.status).toBe(200);
    expect(m.body.user.id).toBe(user.id);
  });

  it("неверный пароль — 401 с кодом и текстом на языке запроса; без токена — 401", async () => {
    const { phone } = await newUser();
    const r = await call(login, req("POST", "/auth/login", { body: { phone, password: "wrong-pass" }, lang: "uz" }));
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("invalid_credentials");
    expect(r.body.error.message).not.toMatch(/[А-Яа-я]/);

    expect((await call(me, req("GET", "/me"))).status).toBe(401);
    expect((await call(me, req("GET", "/me", { token: "x".repeat(43) }))).body.error.code).toBe("unauthorized");
  });

  it("ошибки проверки полей — 400 с fields; не JSON — bad_json", async () => {
    const r = await call(login, req("POST", "/auth/login", { body: { phone: "123", password: "x" } }));
    expect(r.status).toBe(400);
    expect(r.body.error.fields.phone).toBeDefined();
    const bad = await login(new Request("http://localhost/api/v1/auth/login", { method: "POST", body: "{" }), {});
    expect((await bad.json()).error.code).toBe("bad_json");
  });

  it("после 5 неудач вход блокируется на 15 минут — 429", async () => {
    const { phone } = await newUser();
    for (let i = 0; i < 5; i++) await call(login, req("POST", "/auth/login", { body: { phone, password: "wrong-pass" } }));
    const r = await call(login, req("POST", "/auth/login", { body: { phone, password: PASSWORD } }));
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe("too_many_attempts");
  });

  it("заблокированная учётная запись: вход 403, старый токен перестаёт работать", async () => {
    const { phone, user } = await newUser();
    const token = await loginToken(phone);
    await db.user.update({ where: { id: user.id }, data: { status: "BLOCKED" } });
    expect((await call(me, req("GET", "/me", { token }))).status).toBe(401);
    const r = await call(login, req("POST", "/auth/login", { body: { phone, password: PASSWORD } }));
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("account_blocked");
  });

  it("выход: токен больше не действует, push-токены устройства удаляются", async () => {
    const { phone, user } = await newUser();
    const token = await loginToken(phone);
    const fcm = `fcm-${tag}-${"a".repeat(140)}`;
    const saved = await call(saveDevice, req("POST", "/devices", { token, body: { platform: "android", token: fcm } }));
    expect(saved.status).toBe(200);
    expect(await db.deviceToken.count({ where: { userId: user.id } })).toBe(1);
    expect((await call(logout, req("POST", "/auth/logout", { token }))).status).toBe(200);
    expect((await call(me, req("GET", "/me", { token }))).status).toBe(401);
    expect(await db.deviceToken.count({ where: { userId: user.id } })).toBe(0);
  });

  it("push-токен: неверный отклоняется, удалить можно только свой", async () => {
    const a = await newUser();
    const b = await newUser();
    const ta = await loginToken(a.phone);
    const tb = await loginToken(b.phone);
    expect((await call(saveDevice, req("POST", "/devices", { token: ta, body: { platform: "android", token: "short" } }))).status).toBe(400);
    const fcm = `fcm-${tag}-${"b".repeat(140)}`;
    await call(saveDevice, req("POST", "/devices", { token: ta, body: { platform: "android", token: fcm } }));
    await call(deleteDevice, req("DELETE", "/devices", { token: tb, body: { token: fcm } }));
    expect(await db.deviceToken.count({ where: { token: fcm } })).toBe(1);
    await call(deleteDevice, req("DELETE", "/devices", { token: ta, body: { token: fcm } }));
    expect(await db.deviceToken.count({ where: { token: fcm } })).toBe(0);
  });

  it("временный пароль: доступны только /me и смена пароля; смена закрывает другие сессии", async () => {
    const { phone } = await newUser({ mustChangePassword: true });
    const token = await loginToken(phone);
    const other = await loginToken(phone);
    const blocked = await call(setContext, req("PUT", "/me/context", { token, body: {} }));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("password_change_required");
    expect((await call(me, req("GET", "/me", { token }))).body.user.mustChangePassword).toBe(true);

    const noCurrent = await call(changePassword, req("POST", "/me/password", { token, body: { password: "new-password-1" } }));
    expect(noCurrent.status).toBe(400);
    expect(noCurrent.body.error.fields.current).toBeDefined();
    const okR = await call(changePassword, req("POST", "/me/password", { token, body: { current: PASSWORD, password: "new-password-1" } }));
    expect(okR.status).toBe(200);
    expect((await call(me, req("GET", "/me", { token }))).body.user.mustChangePassword).toBe(false);
    expect((await call(me, req("GET", "/me", { token: other }))).status).toBe(401);
  });

  it("вход по коду: токен с окном сброса пароля, новый пароль без старого", async () => {
    const { phone } = await newUser();
    await db.user.update({ where: { phone }, data: { phoneVerifiedAt: new Date() } });
    const rec = await db.loginCode.create({ data: { phone, channel: "SMS", expiresAt: new Date(Date.now() + 300_000) } });
    await db.loginCode.update({ where: { id: rec.id }, data: { codeHash: hashCode(rec.id, "246810") } });

    const wrong = await call(verifyCode, req("POST", "/auth/code/verify", { body: { phone, code: "000000" } }));
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe("invalid_code");

    const r = await call(verifyCode, req("POST", "/auth/code/verify", { body: { phone, code: "246 810" } }));
    expect(r.status).toBe(200);
    expect(new Date(r.body.passwordResetUntil).getTime()).toBeGreaterThan(Date.now());
    const p = await call(changePassword, req("POST", "/me/password", { token: r.body.token, body: { password: "reset-password-1" } }));
    expect(p.status).toBe(200);
  });

  it("выбор магазина: только свой; раздел приложения — shop", async () => {
    const { phone, user } = await newUser();
    const territory = await db.territory.findFirst() ?? (await db.territory.create({ data: { name: `API ${tag}`, type: "REGION" } }));
    const mk = (name: string) =>
      db.shop.create({
        data: { name, phone, address: "Ташкент", lat: 41.3, lng: 69.2, contactName: "Тест", territoryId: territory.id, members: { create: { userId: user.id, role: "OWNER" } } },
      });
    const s1 = await mk(`Магазин A ${tag}`);
    const s2 = await mk(`Магазин B ${tag}`);
    const token = await loginToken(phone);
    const before = await call(me, req("GET", "/me", { token }));
    expect(before.body.section).toBe("shop");
    expect(before.body.shops.find((s: { active: boolean }) => s.active).id).toBe(s1.id);

    const r = await call(setContext, req("PUT", "/me/context", { token, body: { shopId: s2.id } }));
    expect(r.status).toBe(200);
    expect(r.body.shops.find((s: { active: boolean }) => s.active).id).toBe(s2.id);
    expect((await call(setContext, req("PUT", "/me/context", { token, body: { shopId: "foreign" } }))).status).toBe(404);
  });

  it("OpenAPI описывает все маршруты /api/v1", () => {
    const root = path.resolve(import.meta.dirname, "../src/app/api/v1");
    const routes: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (f === "route.ts") routes.push("/" + path.relative(root, dir).split(path.sep).join("/").replace(/\[(\w+)\]/g, "{$1}"));
      }
    };
    walk(root);
    expect(routes.sort()).toEqual(Object.keys(openapi.paths).sort());
  });
});
