import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Обработчики читают сессию из заголовка запроса и через next/headers (общий код: журнал
// остатков, аудит). Вне Next.js подставляем заголовки текущего запроса сами.
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { addToCart, assignCourier, checkout, makeReady, supplierOrderAction } from "@/lib/orders";
import { confirmDelivery, setCredit, startDelivery } from "@/lib/delivery";
import { applyStock } from "@/lib/stock";
import { buildXlsx, readXlsx } from "@/lib/xlsx";
import { GET as supplierExport } from "@/app/api/v1/supplier/export/[kind]/route";
import { GET as shopExport } from "@/app/api/v1/shop/export/[kind]/route";
import { POST as importCheck } from "@/app/api/v1/supplier/catalog/import/route";
import { POST as importApply } from "@/app/api/v1/supplier/catalog/import/apply/route";

// Мобильное API: выгрузки в Excel по токену и загрузка каталога из Excel

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-7);
const actor = { userId: null, onBehalfOfUserId: null };
let n = 0;

type Handler = (r: Request, c: never) => Promise<Response>;
async function call(handler: Handler, method: string, url: string, opts: { token?: string; body?: unknown; key?: string; params?: Record<string, string>; lang?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.key) headers["idempotency-key"] = opts.key;
  if (opts.lang) headers["accept-language"] = opts.lang;
  const req = new Request(`http://localhost/api/v1${url}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  current.headers = req.headers;
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) } as never);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any, replay: res.headers.get("Idempotent-Replay") };
}

let territoryId = "";
let supplierId = "";
let unitId = "";
let owner = { id: "", token: "" };
let courier = { id: "", token: "" };
let rival = { id: "", token: "" };
const place = { paymentMethod: "CASH" as const, deliveryAddress: "ул. Тестовая, 1", contactName: "Приёмщик", contactPhone: "+998901234567" };

async function newUser(name: string) {
  const user = await db.user.create({ data: { phone: `+99899${tag}${String(n++).padStart(2, "0")}`, fullName: name, passwordHash: await hashPassword("x-password-1") } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { id: user.id, token };
}

const key = () => `o-${tag}-${n++}`;

// Магазин с доставленным заказом: принято accepted из qty, получено received
async function deliveredOrder(qty: number, accepted: number, received: number, credit = false) {
  const shopUser = await newUser("API покупатель");
  const shop = await db.shop.create({ data: { name: `Киоск API ${tag}-${n++}`, phone: "+998901234567", address: "ул. Тестовая, 1", lat: 41.3, lng: 69.2, contactName: "Тест", territoryId, members: { create: { userId: shopUser.id, role: "OWNER" } } } });
  await addToCart(shop, supplierId, unitId, qty);
  const r = await checkout(shop, supplierId, place);
  if (!r.placed) throw new Error("not placed");
  await supplierOrderAction(supplierId, r.orderId, "accept", null, "SUPPLIER_OWNER");
  await makeReady(supplierId, r.orderId, "SUPPLIER_OWNER");
  await assignCourier(supplierId, r.orderId, courier.id, "SUPPLIER_OWNER");
  await startDelivery(courier.id, r.orderId);
  if (credit) await setCredit(supplierId, shop.id, true, null);
  const order = await db.order.findUniqueOrThrow({ where: { id: r.orderId }, include: { items: true } });
  await confirmDelivery(courier.id, order.id, { items: order.items.map((i) => ({ id: i.id, delivered: qty, accepted })), received, method: "CASH", qr: order.qrToken! });
  return { shop, shopToken: shopUser.token, id: order.id, number: order.number };
}

// Файл Excel из ответа: первая строка первого листа
async function sheet(handler: Handler, url: string, opts: { token?: string; params?: Record<string, string> }) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const req = new Request(`http://localhost/api/v1${url}`, { headers });
  current.headers = req.headers;
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) } as never);
  const ok = res.headers.get("content-type")?.includes("spreadsheetml");
  return { status: res.status, rows: ok ? readXlsx(Buffer.from(await res.arrayBuffer())) : null };
}

async function upload(table: (string | number | null)[][], token: string, name = "price.xlsx") {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(buildXlsx([{ name: "Каталог", rows: table }]))], name));
  const req = new Request("http://localhost/api/v1/supplier/catalog/import", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form });
  current.headers = req.headers;
  const res = await importCheck(req, {} as never);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any };
}

describe.skipIf(!enabled)("API v1: Excel — выгрузки и загрузка каталога", () => {
  beforeAll(async () => {
    territoryId = (await db.territory.create({ data: { name: `API район Excel ${tag}`, type: "DISTRICT" } })).id;
    const mkSupplier = async (name: string, inn: string, who: string) => {
      const s = await db.supplier.create({ data: { legalName: `ООО ${name}`, displayName: name, inn, legalAddress: "г. Ташкент", phone: "+998900000009", email: "f@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE", territories: { create: { territoryId } } } });
      const u = await newUser(who);
      await db.supplierMember.create({ data: { supplierId: s.id, userId: u.id, role: "OWNER" } });
      return { supplierId: s.id, ...u };
    };
    const a = await mkSupplier(`API Excel ${tag}`, `5${tag}1`, "API хозяин Excel");
    supplierId = a.supplierId;
    owner = a;
    rival = await mkSupplier(`API соперник Excel ${tag}`, `5${tag}2`, "Соперник Excel");
    courier = await newUser("API доставщик Excel");
    await db.supplierMember.create({ data: { supplierId, userId: courier.id, role: "COURIER" } });
    const p = await db.product.create({ data: { supplierId, name: "Чай Excel", sku: `X-${tag}`, units: { create: { kind: "PIECE", price: 10000 } } }, include: { units: true } });
    await db.$transaction((tx) => applyStock(tx, { unitId: p.units[0].id, type: "INITIAL", qty: 500 }, actor));
    unitId = p.units[0].id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("выгрузки поставщика и магазина по токену; права как на сайте", async () => {
    const o = await deliveredOrder(2, 2, 0, true);
    const cat = await sheet(supplierExport, "/supplier/export/catalog", { token: owner.token, params: { kind: "catalog" } });
    expect(cat.status).toBe(200);
    expect(cat.rows![0].slice(0, 2)).toEqual(["Артикул", "Название"]);
    expect(cat.rows!.some((r) => r[1] === "Чай Excel")).toBe(true);

    const orders = await sheet(supplierExport, "/supplier/export/orders?status=closed", { token: owner.token, params: { kind: "orders" } });
    expect(orders.rows!.length).toBe(2);
    expect((await sheet(supplierExport, "/supplier/export/debts", { token: owner.token, params: { kind: "debts" } })).rows!.some((r) => r.includes(o.shop.name))).toBe(true);
    expect((await sheet(supplierExport, "/supplier/export/report?period=month", { token: owner.token, params: { kind: "report" } })).status).toBe(200);
    expect((await sheet(supplierExport, "/supplier/export/report?period=custom&from=2020-01-01&to=2026-01-01", { token: owner.token, params: { kind: "report" } })).status).toBe(400);
    expect((await sheet(supplierExport, "/supplier/export/nope", { token: owner.token, params: { kind: "nope" } })).status).toBe(404);
    expect((await sheet(supplierExport, "/supplier/export/catalog", { params: { kind: "catalog" } })).status).toBe(401);
    expect((await sheet(supplierExport, "/supplier/export/catalog", { token: courier.token, params: { kind: "catalog" } })).status).toBe(403);
    // Чужой поставщик получает только свой каталог
    expect((await sheet(supplierExport, "/supplier/export/catalog", { token: rival.token, params: { kind: "catalog" } })).rows!.some((r) => r[1] === "Чай Excel")).toBe(false);

    const shopOrders = await sheet(shopExport, "/shop/export/orders", { token: o.shopToken, params: { kind: "orders" } });
    expect(shopOrders.rows!.length).toBe(2);
    expect((await sheet(shopExport, "/shop/export/debts", { token: o.shopToken, params: { kind: "debts" } })).status).toBe(200);
    // Сотрудник магазина — заказы да, долги нет
    const staff = await newUser("API сотрудник Excel");
    await db.shopMember.create({ data: { shopId: o.shop.id, userId: staff.id, role: "STAFF" } });
    expect((await sheet(shopExport, "/shop/export/orders", { token: staff.token, params: { kind: "orders" } })).status).toBe(200);
    expect((await sheet(shopExport, "/shop/export/debts", { token: staff.token, params: { kind: "debts" } })).status).toBe(403);
    expect((await sheet(shopExport, "/shop/export/report", { token: o.shopToken, params: { kind: "report" } })).status).toBe(404);
  });

  it("загрузка каталога: проверка ничего не меняет, применение — один раз", async () => {
    const before = await db.product.count({ where: { supplierId } });
    const qtyBefore = Number((await db.productUnit.findUniqueOrThrow({ where: { id: unitId } })).physicalQty);
    const check = await upload(
      [
        ["Артикул", "Название", "Категория", "Единица", "Цена", "Приход"],
        [`X-${tag}`, "Чай Excel", "", "шт", 12000, 10],
        [null, "Кофе Excel", "Напитки", "шт", 30000, 5],
        [null, "", "", "шт", 100, null],
        [null, "Сахар Excel", "", "кг", -5, null],
      ],
      owner.token,
    );
    expect(check.status).toBe(200);
    expect(check.body).toMatchObject({ fileName: "price.xlsx", rows: 2, plan: { newProducts: ["Кофе Excel"], unchanged: 0 } });
    expect(check.body.plan.prices).toMatchObject([{ old: 10000, new: 12000, drop: false }]);
    expect(check.body.plan.incomes.map((i: { qty: number }) => i.qty)).toEqual([10, 5]);
    expect(check.body.rowErrors).toHaveLength(2);
    expect(await db.product.count({ where: { supplierId } })).toBe(before);

    // Ключ обязателен
    expect((await call(importApply, "POST", "/supplier/catalog/import/apply", { token: owner.token, body: { payload: check.body.payload, fileName: "price.xlsx" } })).status).toBe(400);
    const k = key();
    const applied = await call(importApply, "POST", "/supplier/catalog/import/apply", { token: owner.token, key: k, body: { payload: check.body.payload, fileName: "price.xlsx" } });
    expect(applied.status).toBe(200);
    expect(applied.body).toMatchObject({ done: true, plan: { newProducts: ["Кофе Excel"] } });
    const again = await call(importApply, "POST", "/supplier/catalog/import/apply", { token: owner.token, key: k, body: { payload: check.body.payload, fileName: "price.xlsx" } });
    expect(again.replay).toBe("true");
    const unit = await db.productUnit.findUniqueOrThrow({ where: { id: unitId } });
    expect(Number(unit.price)).toBe(12000);
    expect(Number(unit.physicalQty)).toBe(qtyBefore + 10);
    expect(await db.product.count({ where: { supplierId } })).toBe(before + 1);
    const coffee = await db.product.findFirstOrThrow({ where: { supplierId, name: "Кофе Excel" }, include: { units: true, category: true } });
    expect(coffee.category?.name).toBe("Напитки");
    expect(Number(coffee.units[0].physicalQty)).toBe(5);
    // Журнал действий
    expect(await db.auditLog.count({ where: { supplierId, action: "catalog.import" } })).toBe(1);
  });

  it("загрузка: неверный файл, пустая таблица, чужие права", async () => {
    const form = new FormData();
    form.append("file", new File([new Uint8Array([1, 2, 3])], "x.xlsx"));
    const req = new Request("http://localhost/api/v1/supplier/catalog/import", { method: "POST", headers: { authorization: `Bearer ${owner.token}` }, body: form });
    current.headers = req.headers;
    const bad = await importCheck(req, {} as never);
    expect(bad.status).toBe(400);
    const empty = await upload([["Артикул", "Название"], [null, ""]], owner.token);
    expect(empty.status).toBe(422);
    expect((await upload([["Название"], ["Чай"]], courier.token)).status).toBe(403);
    const noName = await upload([["Цена"], [100]], owner.token);
    expect(noName.status).toBe(422);
    expect(noName.body.error.rowErrors[0]).toMatch(/Название/);
  });
});
