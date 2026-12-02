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
import { GET as listProducts, POST as createProduct } from "@/app/api/v1/supplier/products/route";
import { GET as getProduct, PUT as updateProduct } from "@/app/api/v1/supplier/products/[id]/route";
import { POST as addUnit } from "@/app/api/v1/supplier/products/[id]/units/route";
import { PUT as updateUnit } from "@/app/api/v1/supplier/units/[id]/route";
import { POST as stockOp } from "@/app/api/v1/supplier/units/[id]/stock/route";
import { GET as movements } from "@/app/api/v1/supplier/units/[id]/movements/route";
import { GET as listCategories, POST as createCategory } from "@/app/api/v1/supplier/categories/route";
import { PUT as updateCategory } from "@/app/api/v1/supplier/categories/[id]/route";

// Мобильное API, шаг 4 (часть 2): поставщик — каталог, цены, склад

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-7);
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

let supplierId = "";
let owner = { id: "", token: "" };
let rival = { id: "", token: "" };

async function newOwner(name: string, inn: string) {
  const s = await db.supplier.create({ data: { legalName: name, displayName: name, inn, legalAddress: "-", phone: "+998900000008", email: "w@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE" } });
  const user = await db.user.create({ data: { phone: `+99898${tag}${String(n++).padStart(2, "0")}`, fullName: name, passwordHash: await hashPassword("x-password-1") } });
  await db.supplierMember.create({ data: { supplierId: s.id, userId: user.id, role: "OWNER" } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { supplierId: s.id, id: user.id, token };
}

const key = () => `k-${tag}-${n++}`;
const create = (body: object, k = key(), token = owner.token) => call(createProduct, "POST", "/supplier/products", { token, key: k, body });
const unitOf = async (id: string) => db.productUnit.findUniqueOrThrow({ where: { id } });

describe.skipIf(!enabled)("API v1: поставщик, каталог и склад", () => {
  beforeAll(async () => {
    const a = await newOwner(`API склад ${tag}`, `4${tag}1`);
    supplierId = a.supplierId;
    owner = a;
    rival = await newOwner(`API конкурент ${tag}`, `4${tag}2`);
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("категории: создать, повтор не дублирует, переименовать, в архив", async () => {
    const c1 = await call(createCategory, "POST", "/supplier/categories", { token: owner.token, body: { name: "Напитки" } });
    expect(c1.status).toBe(201);
    const c2 = await call(createCategory, "POST", "/supplier/categories", { token: owner.token, body: { name: "Напитки" } });
    expect(c2.status).toBe(200);
    expect(c2.body).toMatchObject({ id: c1.body.id, created: false });
    expect(c2.body.categories).toHaveLength(1);
    await call(createCategory, "POST", "/supplier/categories", { token: owner.token, body: { name: "Сладости" } });
    const id = c1.body.id;
    const dup = await call(updateCategory, "PUT", `/supplier/categories/${id}`, { token: owner.token, params: { id }, body: { name: "Сладости" } });
    expect(dup.status).toBe(400);
    const up = await call(updateCategory, "PUT", `/supplier/categories/${id}`, { token: owner.token, params: { id }, body: { name: "Вода и соки", archived: true } });
    expect(up.body.categories.find((c: { id: string }) => c.id === id)).toMatchObject({ name: "Вода и соки", archived: true });
    expect((await call(updateCategory, "PUT", `/supplier/categories/${id}`, { token: rival.token, params: { id }, body: { name: "Чужая" } })).status).toBe(404);
    expect((await call(listCategories, "GET", "/supplier/categories", { token: owner.token })).body.categories).toHaveLength(2);
  });

  it("новый товар: единицы, цены, начальный остаток; повтор с тем же ключом не создаёт второй", async () => {
    expect((await call(createProduct, "POST", "/supplier/products", { token: owner.token, body: { name: "Без ключа", units: [{ kind: "PIECE" }] } })).status).toBe(400);
    const bad = await create({ name: "", units: [] });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(["name", "units"]));
    expect((await create({ name: "Дубль", units: [{ kind: "PIECE" }, { kind: "PIECE" }] })).status).toBe(400);
    expect((await create({ name: "Другая", units: [{ kind: "OTHER" }] })).status).toBe(400);
    expect((await create({ name: "Чужая категория", categoryId: "nope", units: [{ kind: "PIECE" }] })).status).toBe(400);

    const k = key();
    const body = { name: `Лимонад ${tag}`, brand: "API", weightKg: 1.5, attributes: [{ name: "Объём", value: "1,5 л" }], units: [{ kind: "PIECE", price: 9000, qty: 40 }, { kind: "KG", price: null }] };
    const r = await create(body, k);
    expect(r.status).toBe(201);
    const p = r.body.product;
    expect(p).toMatchObject({ name: body.name, brand: "API", weightKg: 1.5, isAvailable: true, archived: false, photos: [], attributes: [{ name: "Объём", value: "1,5 л" }] });
    expect(p.sku).toBeTruthy();
    expect(p.units[0]).toMatchObject({ kind: "PIECE", price: 9000, physical: 40, reserved: 0, available: 40, isActive: true, fraction: false, low: false });
    expect(p.units[1]).toMatchObject({ kind: "KG", price: null, physical: 0, fraction: true });
    const again = await create(body, k);
    expect(again.replay).toBe("true");
    expect(again.body.product.id).toBe(p.id);
    expect(await db.product.count({ where: { supplierId, name: body.name } })).toBe(1);
    // Кто завёл остаток и цену — в журналах
    expect((await db.stockMovement.findFirstOrThrow({ where: { productUnitId: p.units[0].id } })).userId).toBe(owner.id);
    expect((await db.priceHistory.findFirstOrThrow({ where: { productUnitId: p.units[0].id } })).userId).toBe(owner.id);

    // Чужой поставщик товар не видит и не меняет
    expect((await call(getProduct, "GET", `/supplier/products/${p.id}`, { token: rival.token, params: { id: p.id } })).status).toBe(404);
    expect((await call(updateProduct, "PUT", `/supplier/products/${p.id}`, { token: rival.token, params: { id: p.id }, body: { name: "Взлом" } })).status).toBe(404);
    expect((await call(updateUnit, "PUT", `/supplier/units/${p.units[0].id}`, { token: rival.token, params: { id: p.units[0].id }, body: { price: 1 } })).status).toBe(404);
    expect((await call(stockOp, "POST", `/supplier/units/${p.units[0].id}/stock`, { token: rival.token, key: key(), params: { id: p.units[0].id }, body: { type: "INCOME", qty: 5 } })).status).toBe(404);
    expect((await call(listProducts, "GET", "/supplier/products", { token: rival.token })).body.products).toHaveLength(0);
  });

  it("список: страницы, поиск, сверка по since, архив", async () => {
    const a = (await create({ name: `Печенье ${tag}`, units: [{ kind: "BOX", price: 50000, qty: 3 }] })).body.product;
    const b = (await create({ name: `Вафли ${tag}`, units: [{ kind: "PIECE", price: 4000 }] })).body.product;
    const all = await call(listProducts, "GET", "/supplier/products", { token: owner.token, lang: "uz" });
    expect(all.status).toBe(200);
    const ids = all.body.products.map((p: { id: string }) => p.id);
    expect(ids).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(all.body.categories).toBeDefined();
    expect(all.body.products[0].units[0].label).not.toMatch(/[А-Яа-я]/);
    const p1 = await call(listProducts, "GET", "/supplier/products?limit=1", { token: owner.token });
    const p2 = await call(listProducts, "GET", `/supplier/products?limit=1&cursor=${p1.body.nextCursor}`, { token: owner.token });
    expect(p2.body.products[0].id).not.toBe(p1.body.products[0].id);
    expect(p2.body.categories).toBeUndefined();
    const found = await call(listProducts, "GET", `/supplier/products?q=${encodeURIComponent("вафл")}`, { token: owner.token });
    expect(found.body.products.map((p: { id: string }) => p.id)).toEqual([b.id]);

    const since = encodeURIComponent(all.body.serverTime);
    const sync = () => call(listProducts, "GET", `/supplier/products?since=${since}`, { token: owner.token });
    expect((await sync()).body.products).toHaveLength(0);
    // Изменилась цена — товар приходит в сверке
    await call(updateUnit, "PUT", `/supplier/units/${b.units[0].id}`, { token: owner.token, params: { id: b.units[0].id }, body: { price: 4500 } });
    expect((await sync()).body.products.map((p: { id: string }) => p.id)).toEqual([b.id]);
    // Ушёл в архив — приходит с archived: true и пропадает из обычного списка
    const arch = await call(updateProduct, "PUT", `/supplier/products/${a.id}`, { token: owner.token, params: { id: a.id }, body: { archived: true } });
    expect(arch.body.product.archived).toBe(true);
    expect((await sync()).body.products.find((p: { id: string }) => p.id === a.id)).toMatchObject({ archived: true });
    expect((await call(listProducts, "GET", "/supplier/products", { token: owner.token })).body.products.map((p: { id: string }) => p.id)).not.toContain(a.id);
    expect((await call(listProducts, "GET", "/supplier/products?archived=1", { token: owner.token })).body.products.map((p: { id: string }) => p.id)).toEqual([a.id]);
    await call(updateProduct, "PUT", `/supplier/products/${a.id}`, { token: owner.token, params: { id: a.id }, body: { archived: false } });
    expect(await db.auditLog.count({ where: { entityId: a.id, action: { in: ["archive", "restore"] } } })).toBe(2);
  });

  it("изменение товара: только переданные поля, повтор ничего не пишет в журнал", async () => {
    const p = (await create({ name: `Сок ${tag}`, brand: "Старый", description: "Было", units: [{ kind: "PIECE", price: 7000 }] })).body.product;
    const url = `/supplier/products/${p.id}`;
    const up = () => call(updateProduct, "PUT", url, { token: owner.token, params: { id: p.id }, body: { brand: "Новый", isAvailable: false, description: null } });
    const r = await up();
    expect(r.body.product).toMatchObject({ name: `Сок ${tag}`, brand: "Новый", isAvailable: false, description: null, sku: p.sku });
    await up();
    expect(await db.auditLog.count({ where: { entity: "Product", entityId: p.id, action: "update" } })).toBe(1);
    expect((await call(updateProduct, "PUT", url, { token: owner.token, params: { id: p.id }, body: { name: "" } })).status).toBe(400);
  });

  it("единицы: цена, минимум, порог, продажа; резкое снижение цены уходит на проверку", async () => {
    const p = (await create({ name: `Масло ${tag}`, units: [{ kind: "PIECE", price: 20000, qty: 10 }] })).body.product;
    const u = p.units[0];
    const put = (body: object) => call(updateUnit, "PUT", `/supplier/units/${u.id}`, { token: owner.token, params: { id: u.id }, body });
    const r = await put({ price: 21000, minOrderQty: 2, lowStockThreshold: 15 });
    expect(r.status).toBe(200);
    expect(r.body.priceReview).toBe(false);
    expect(r.body.product.units[0]).toMatchObject({ price: 21000, minOrderQty: 2, lowStockThreshold: 15, low: true });
    await put({ price: 21000, minOrderQty: 2, lowStockThreshold: 15 });
    expect(await db.priceHistory.count({ where: { productUnitId: u.id } })).toBe(2);
    expect((await put({ minOrderQty: 1.5 })).status).toBe(400);
    const drop = await put({ price: 10000 });
    expect(drop.body.priceReview).toBe(true);
    expect(await db.antifraudEvent.count({ where: { productUnitId: u.id } })).toBe(1);
    const off = await put({ isActive: false, lowStockThreshold: null, price: null });
    expect(off.body.product.units[0]).toMatchObject({ isActive: false, lowStockThreshold: null, price: null, low: false });

    // Вторая единица
    const k = key();
    const add = () => call(addUnit, "POST", `/supplier/products/${p.id}/units`, { token: owner.token, key: k, params: { id: p.id }, body: { kind: "BOX", price: 200000, qty: 2 } });
    const a1 = await add();
    expect(a1.status).toBe(201);
    expect(a1.body.product.units).toHaveLength(2);
    expect((await add()).replay).toBe("true");
    expect(await db.productUnit.count({ where: { productId: p.id } })).toBe(2);
    expect((await call(addUnit, "POST", `/supplier/products/${p.id}/units`, { token: owner.token, key: key(), params: { id: p.id }, body: { kind: "BOX", price: 1 } })).status).toBe(422);
  });

  it("склад: приход, списание, корректировка; повтор с тем же ключом не проводит второй раз", async () => {
    const p = (await create({ name: `Мука ${tag}`, units: [{ kind: "KG", price: 8000, qty: 10 }] })).body.product;
    const id = p.units[0].id;
    const op = (body: object, k = key()) => call(stockOp, "POST", `/supplier/units/${id}/stock`, { token: owner.token, key: k, params: { id }, body });
    expect((await call(stockOp, "POST", `/supplier/units/${id}/stock`, { token: owner.token, params: { id }, body: { type: "INCOME", qty: 5 } })).status).toBe(400);
    const k = key();
    const inc = await op({ type: "INCOME", qty: 5.5 }, k);
    expect(inc.status).toBe(200);
    expect(inc.body.product.units[0]).toMatchObject({ physical: 15.5, available: 15.5 });
    expect((await op({ type: "INCOME", qty: 5.5 }, k)).replay).toBe("true");
    expect(Number((await unitOf(id)).physicalQty)).toBe(15.5);

    const noReason = await op({ type: "WRITE_OFF", qty: 1 });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.fields.reason).toBeTruthy();
    expect((await op({ type: "INCOME", qty: -1 })).body.error.fields.qty).toBeTruthy();
    expect((await op({ type: "WRITE_OFF", qty: 0.5, reason: "Порвался мешок" })).body.product.units[0].physical).toBe(15);
    expect((await op({ type: "ADJUSTMENT", qty: -5, reason: "Пересчёт" })).body.product.units[0].physical).toBe(10);
    // Списать больше, чем есть, нельзя
    const over = await op({ type: "WRITE_OFF", qty: 100, reason: "Ошибка" });
    expect(over.status).toBe(422);
    expect(over.body.error.code).toBe("rejected");
    expect(Number((await unitOf(id)).physicalQty)).toBe(10);

    const log = await call(movements, "GET", `/supplier/units/${id}/movements?limit=3`, { token: owner.token, params: { id }, lang: "uz" });
    expect(log.body.movements.map((m: { type: string }) => m.type)).toEqual(["ADJUSTMENT", "WRITE_OFF", "INCOME"]);
    expect(log.body.movements[0]).toMatchObject({ physicalDelta: -5, physicalAfter: 10, reason: "Пересчёт", userName: `API склад ${tag}` });
    expect(log.body.movements[0].typeText).not.toMatch(/[А-Яа-я]/);
    const rest = await call(movements, "GET", `/supplier/units/${id}/movements?limit=3&cursor=${log.body.nextCursor}`, { token: owner.token, params: { id } });
    expect(rest.body.movements.map((m: { type: string }) => m.type)).toEqual(["INITIAL"]);
    expect((await call(movements, "GET", `/supplier/units/${id}/movements`, { token: rival.token, params: { id } })).status).toBe(404);
  });
});
