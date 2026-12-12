import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

import { db } from "@/lib/db";
import { hashPassword, verifyLoginPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { OrderError, setCartQtyByUnit } from "@/lib/orders";
import { applyStock } from "@/lib/stock";
import { POST as registerShop } from "@/app/api/v1/auth/register/shop/route";

// Проверка 2026-12-12 (Claude BugHunter): лимит новых организаций для вошедшего пользователя,
// одинаковое время входа для чужих номеров, остатки чужого поставщика в ответе корзины.

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-6);
let territoryId = "";
let otherTerritoryId = "";

async function call(token: string, body: unknown) {
  const req = new Request("http://localhost/api/v1/auth/register/shop", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, "user-agent": "test", "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify(body),
  });
  current.headers = req.headers;
  const res = await registerShop(req, { params: Promise.resolve({}) } as never);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any };
}

describe.skipIf(!enabled)("аудит 2026-12-12", () => {
  beforeAll(async () => {
    process.env.UPLOAD_DIR = await mkdtemp(path.join(os.tmpdir(), "audit-1212-"));
    territoryId = (await db.territory.create({ data: { name: `Город 1212 ${tag}`, type: "CITY" } })).id;
    otherTerritoryId = (await db.territory.create({ data: { name: `Другой город 1212 ${tag}`, type: "CITY" } })).id;
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("вошедший пользователь создаёт не больше 5 организаций в сутки", async () => {
    const user = await db.user.create({ data: { phone: `+99893${tag}01`, fullName: "Сотрудник", passwordHash: await hashPassword("pass-12345"), phoneVerifiedAt: new Date() } });
    const { token } = await issueSession(user.id, {}, { ip: null, userAgent: null });
    const shop = (i: number) => ({ name: `Точка ${tag}-${i}`, address: "ул. Лимита, 1", territoryId, lat: 41.3, lng: 69.2 });
    for (let i = 0; i < 5; i++) expect((await call(token, shop(i))).status).toBe(201);
    const r = await call(token, shop(5));
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe("too_many_registrations");
    expect(await db.shopMember.count({ where: { userId: user.id } })).toBe(5);
  });

  it("вход на несуществующий номер проверяет пароль так же долго, как на настоящий", async () => {
    const hash = await hashPassword("pass-12345");
    const t0 = performance.now();
    expect(await verifyLoginPassword("wrong-pass", { passwordHash: hash })).toBe(false);
    const real = performance.now() - t0;
    const t1 = performance.now();
    expect(await verifyLoginPassword("wrong-pass", null)).toBe(false);
    const missing = performance.now() - t1;
    expect(missing).toBeGreaterThan(real / 3);
  });

  it("корзина не показывает остаток поставщика, который не возит магазину", async () => {
    const actor = { userId: null, onBehalfOfUserId: null };
    const s = await db.supplier.create({
      data: {
        legalName: "Поставщик", displayName: `Чужой 1212 ${tag}`, legalAddress: "-", phone: "+998900000002", email: "s@t.uz", contactPerson: "-", officeAddress: "-",
        status: "ACTIVE", territories: { create: { territoryId: otherTerritoryId } },
      },
    });
    const p = await db.product.create({ data: { supplierId: s.id, name: "Товар", units: { create: { kind: "PIECE", price: 1000, minOrderQty: 100 } } }, include: { units: true } });
    await db.$transaction((tx) => applyStock(tx, { unitId: p.units[0].id, type: "INITIAL", qty: 7 }, actor));
    const shop = await db.shop.create({ data: { name: `Магазин 1212 ${tag}`, phone: "+998901234567", address: "-", lat: 41.3, lng: 69.2, contactName: "-", territoryId } });

    const err = await setCartQtyByUnit(shop, s.id, p.units[0].id, 5).catch((e) => e);
    expect(err).toBeInstanceOf(OrderError);
    expect(err.message).toBe("Поставщик недоступен");
    expect(err.message).not.toContain("7");
    // Единица другого поставщика под чужим supplierId — тоже отказ без подробностей
    const err2 = await setCartQtyByUnit({ ...shop, territoryId: otherTerritoryId }, "not-this-supplier", p.units[0].id, 5).catch((e) => e);
    expect(err2.message).toBe("Товар недоступен для заказа");
  });
});
