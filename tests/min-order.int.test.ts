import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));
vi.mock("@/lib/auth/current", () => ({ getAuth: async () => null }));

import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { addToCart, checkout } from "@/lib/orders";
import { applyStock } from "@/lib/stock";
import { supplierTermsForShop } from "@/lib/supplier-terms";
import { GET as getLimits, POST as postLimit } from "@/app/api/v1/supplier/min-order/route";
import { PUT as putLimit, DELETE as deleteLimit } from "@/app/api/v1/supplier/min-order/[id]/route";
import { GET as shopSuppliers } from "@/app/api/v1/shop/suppliers/route";
import { GET as shopDays } from "@/app/api/v1/shop/delivery-days/route";

// Минимальная сумма заказа по районам: поставщик создаёт лимиты и отмечает в них районы;
// магазин видит минимум своего района и не может оформить заказ меньше.

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-7);
let n = 0;
const actor = { userId: null, onBehalfOfUserId: null };
const delivery = { paymentMethod: "CASH" as const, deliveryAddress: "-", contactName: "-", contactPhone: "+998901234567" };

type Handler = (r: Request, c: never) => Promise<Response>;
async function call(handler: Handler, method: string, url: string, opts: { token?: string; body?: unknown; params?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const req = new Request(`http://localhost/api/v1${url}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  current.headers = req.headers;
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) } as never);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any };
}

async function newUser(name: string) {
  const user = await db.user.create({ data: { phone: `+99896${tag}${String(n++).padStart(2, "0")}`, fullName: name, passwordHash: await hashPassword("x-password-1") } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { id: user.id, token };
}

let city = "", far = "", farCity = "", supplierId = "", otherSupplierId = "", unitId = "";
let owner = { id: "", token: "" };
let courier = { id: "", token: "" };
let shopUser = { id: "", token: "" };
let cityShopId = "";
let farShopId = "";

describe.skipIf(!enabled)("минимальная сумма заказа по районам", () => {
  beforeAll(async () => {
    const region = await db.territory.create({ data: { name: `Хорезм ${tag}`, type: "REGION" } });
    city = (await db.territory.create({ data: { name: `Ургенч ${tag}`, type: "CITY", parentId: region.id } })).id;
    farCity = (await db.territory.create({ data: { name: `Питнак ${tag}`, type: "CITY", parentId: region.id } })).id;
    // Магазин стоит в районе города Питнак, поставщик отметил сам город — минимум берётся с города
    far = (await db.territory.create({ data: { name: `Махалля ${tag}`, type: "DISTRICT", parentId: farCity } })).id;
    owner = await newUser("Владелец минимума");
    courier = await newUser("Доставщик минимума");
    const s = await db.supplier.create({
      data: {
        legalName: `Минимум ${tag}`, displayName: `Минимум ${tag}`, inn: `6${tag}1`, legalAddress: "-", phone: "+998900000006", email: "m@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE", orderCutoffHour: null,
        territories: { create: [{ territoryId: city }, { territoryId: farCity }] },
        members: { create: [{ userId: owner.id, role: "OWNER" }, { userId: courier.id, role: "COURIER" }] },
      },
    });
    supplierId = s.id;
    otherSupplierId = (
      await db.supplier.create({
        data: { legalName: `Чужой ${tag}`, displayName: `Чужой ${tag}`, inn: `6${tag}2`, legalAddress: "-", phone: "+998900000007", email: "c@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE" },
      })
    ).id;
    const p = await db.product.create({ data: { supplierId, name: "Мука", units: { create: { kind: "PIECE", price: 100000 } } }, include: { units: true } });
    unitId = p.units[0].id;
    await db.$transaction((tx) => applyStock(tx, { unitId, type: "INITIAL", qty: 1000 }, actor));

    shopUser = await newUser("Магазин минимума");
    const mkShop = async (territoryId: string, withUser: boolean) => {
      const shop = await db.shop.create({
        data: { name: `Магазин ${tag} ${n++}`, phone: "+998901234567", address: "-", lat: 41.5, lng: 60.6, contactName: "-", territoryId, ...(withUser ? { members: { create: { userId: shopUser.id, role: "OWNER" as const } } } : {}) },
      });
      await db.shopAccount.create({ data: { shopId: shop.id, supplierId } });
      return shop.id;
    };
    cityShopId = await mkShop(city, false);
    farShopId = await mkShop(far, true);
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("без лимитов минимума нет", async () => {
    const r = await call(getLimits, "GET", "/supplier/min-order", { token: owner.token });
    expect(r.status).toBe(200);
    expect(r.body.limits).toEqual([]);
    expect(r.body.freeCount).toBe(2);
    expect((await supplierTermsForShop(db, supplierId, far)).minOrderTotal).toBeNull();
  });

  it("поставщик создаёт лимиты; район — только в одном лимите", async () => {
    const a = await call(postLimit, "POST", "/supplier/min-order", { token: owner.token, body: { name: "Все", amount: 1000000, territoryIds: [city, farCity] } });
    expect(a.status).toBe(201);
    // Питнак переходит в новый лимит «Дальние»
    const b = await call(postLimit, "POST", "/supplier/min-order", { token: owner.token, body: { name: "Дальние", amount: 3000000, territoryIds: [farCity] } });
    expect(b.status).toBe(201);
    const byName = Object.fromEntries(b.body.limits.map((l: { name: string; territoryIds: string[] }) => [l.name, l.territoryIds]));
    expect(byName).toEqual({ Все: [city], Дальние: [farCity] });
    expect(b.body.freeCount).toBe(0);

    expect((await supplierTermsForShop(db, supplierId, city)).minOrderTotal).toBe(1000000);
    const farTerms = await supplierTermsForShop(db, supplierId, far);
    expect(farTerms).toMatchObject({ minOrderTotal: 3000000, minOrderLimitName: "Дальние" });

    // Магазинам, которые уже работают с поставщиком, — уведомление о новом минимуме
    const notes = await db.notification.findMany({ where: { userId: shopUser.id, type: "minorder.changed" } });
    expect(notes.length).toBeGreaterThan(0);
  });

  it("ошибки: чужой район, пустое название, чужой лимит, доставщик", async () => {
    const bad = await call(postLimit, "POST", "/supplier/min-order", { token: owner.token, body: { name: "X", amount: 5, territoryIds: [far] } });
    expect(bad.status).toBe(422);
    const empty = await call(postLimit, "POST", "/supplier/min-order", { token: owner.token, body: { name: " ", amount: 5, territoryIds: [] } });
    expect(empty.status).toBe(400);
    const zero = await call(postLimit, "POST", "/supplier/min-order", { token: owner.token, body: { name: "Ноль", amount: 0, territoryIds: [] } });
    expect(zero.status).toBe(400);
    const foreign = await db.minOrderLimit.create({ data: { supplierId: otherSupplierId, name: "Чужой", amount: 1 } });
    const r = await call(putLimit, "PUT", `/supplier/min-order/${foreign.id}`, { token: owner.token, body: { amount: 2 }, params: { id: foreign.id } });
    expect(r.status).toBe(422);
    const d = await call(deleteLimit, "DELETE", `/supplier/min-order/${foreign.id}`, { token: owner.token, params: { id: foreign.id } });
    expect(d.status).toBe(422);
    const c = await call(getLimits, "GET", "/supplier/min-order", { token: courier.token });
    expect(c.status).toBe(403);
  });

  it("магазин видит минимум своего района заранее", async () => {
    const list = await call(shopSuppliers, "GET", "/shop/suppliers", { token: shopUser.token });
    expect(list.status).toBe(200);
    const mine = list.body.suppliers.find((s: { id: string }) => s.id === supplierId);
    expect(mine).toMatchObject({ minOrderTotal: 3000000, minOrderLimitName: "Дальние" });
    const days = await call(shopDays, "GET", "/shop/delivery-days", { token: shopUser.token });
    expect(days.body.suppliers.find((s: { id: string }) => s.id === supplierId).minOrderTotal).toBe(3000000);
  });

  it("заказ меньше минимума района не оформляется", async () => {
    const farShop = await db.shop.findUniqueOrThrow({ where: { id: farShopId } });
    await addToCart(farShop, supplierId, unitId, 20); // 2 000 000 < 3 000 000
    await expect(checkout(farShop, supplierId, delivery)).rejects.toThrow(/Минимальная сумма заказа в ваш район — 3\s000\s000 сум\. Добавьте товаров ещё на 1\s000\s000 сум/);
    // Тот же заказ в городе проходит: там минимум 1 000 000
    const cityShop = await db.shop.findUniqueOrThrow({ where: { id: cityShopId } });
    await addToCart(cityShop, supplierId, unitId, 20);
    expect((await checkout(cityShop, supplierId, delivery)).placed).toBe(true);
    await addToCart(farShop, supplierId, unitId, 10);
    expect((await checkout(farShop, supplierId, delivery)).placed).toBe(true);
  });

  it("изменение и удаление лимита", async () => {
    const limits = (await call(getLimits, "GET", "/supplier/min-order", { token: owner.token })).body.limits;
    const farLimit = limits.find((l: { name: string }) => l.name === "Дальние");
    const same = await call(putLimit, "PUT", `/supplier/min-order/${farLimit.id}`, { token: owner.token, body: { amount: 3000000 }, params: { id: farLimit.id } });
    expect(same.body.changed).toBe(false);
    const up = await call(putLimit, "PUT", `/supplier/min-order/${farLimit.id}`, { token: owner.token, body: { name: "Питнак", amount: 2500000 }, params: { id: farLimit.id } });
    expect(up.status).toBe(200);
    expect((await supplierTermsForShop(db, supplierId, far)).minOrderTotal).toBe(2500000);
    // Пустой список районов — лимит остаётся, районы без минимума
    await call(putLimit, "PUT", `/supplier/min-order/${farLimit.id}`, { token: owner.token, body: { territoryIds: [] }, params: { id: farLimit.id } });
    expect((await supplierTermsForShop(db, supplierId, far)).minOrderTotal).toBeNull();
    const del = await call(deleteLimit, "DELETE", `/supplier/min-order/${farLimit.id}`, { token: owner.token, params: { id: farLimit.id } });
    expect(del.status).toBe(200);
    expect(del.body.limits).toHaveLength(1);
    expect(del.body.freeCount).toBe(1);
    const audit = await db.auditLog.count({ where: { supplierId, action: { startsWith: "minorder." } } });
    expect(audit).toBeGreaterThanOrEqual(4);
  });

  it("убранный из территории район уходит и из лимита", async () => {
    await db.supplierTerritory.delete({ where: { supplierId_territoryId: { supplierId, territoryId: city } } });
    const r = await call(getLimits, "GET", "/supplier/min-order", { token: owner.token });
    expect(r.body.limits[0].territoryIds).toEqual([]);
  });
});
