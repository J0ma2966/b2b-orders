import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Обработчики читают сессию из заголовка запроса и через next/headers (общий код: журнал
// остатков, аудит). Вне Next.js подставляем заголовки текущего запроса сами.
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

import { setSupplierMin } from "./min-order-helper";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { applyStock } from "@/lib/stock";
import { purgeIdempotency } from "@/lib/api/idempotency";
import { GET as suppliers } from "@/app/api/v1/shop/suppliers/route";
import { GET as catalog } from "@/app/api/v1/shop/suppliers/[id]/catalog/route";
import { GET as product } from "@/app/api/v1/shop/products/[id]/route";
import { DELETE as unfavorite, PUT as favorite } from "@/app/api/v1/shop/favorites/[productId]/route";
import { DELETE as clearCart, GET as getCart, PUT as putCart } from "@/app/api/v1/shop/cart/route";
import { GET as listOrders, POST as placeOrder } from "@/app/api/v1/shop/orders/route";
import { GET as getOrder } from "@/app/api/v1/shop/orders/[id]/route";
import { POST as cancelOrder } from "@/app/api/v1/shop/orders/[id]/cancel/route";
import { POST as repeatOrder } from "@/app/api/v1/shop/orders/[id]/repeat/route";
import { GET as debts } from "@/app/api/v1/shop/debts/route";

// Мобильное API, шаг 2: магазин — поставщики, каталог, корзина, оформление, заказы, долги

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
let otherSupplierId = "";
let water = { productId: "", unitId: "" };
let gift = { productId: "", unitId: "" };
let chips = { productId: "", unitId: "" };
let rice = { productId: "", unitId: "" };

async function newUser() {
  const user = await db.user.create({ data: { phone: `+99896${tag}${String(n++).padStart(2, "0")}`, fullName: "API магазин", passwordHash: await hashPassword("x-password-1") } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { user, token };
}

async function newShop(role: "OWNER" | "STAFF" = "OWNER") {
  const { user, token } = await newUser();
  const shop = await db.shop.create({
    data: { name: `Магазин API ${tag}-${n}`, phone: "+998901234567", address: "ул. Тестовая, 1", lat: 41.3, lng: 69.2, contactName: "Тест", territoryId, members: { create: { userId: user.id, role } } },
  });
  return { user, token, shop };
}

const checkoutBody = () => ({ supplierId, paymentMethod: "CASH", deliveryAddress: "ул. Тестовая, 1", contactName: "Тест", contactPhone: "90 123-45-67" });
const avail = async (unitId: string) => {
  const u = await db.productUnit.findUniqueOrThrow({ where: { id: unitId } });
  return Number(u.physicalQty) - Number(u.reservedQty);
};

describe.skipIf(!enabled)("API v1: магазин", () => {
  beforeAll(async () => {
    const t = await db.territory.create({ data: { name: `API район ${tag}`, type: "DISTRICT" } });
    territoryId = t.id;
    const other = await db.territory.create({ data: { name: `API чужой район ${tag}`, type: "DISTRICT" } });
    const mkSupplier = (name: string, inn: string, territory: string) =>
      db.supplier.create({
        data: { legalName: name, displayName: name, inn, legalAddress: "-", phone: "+998900000002", email: "s@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE", orderCutoffHour: null, territories: { create: { territoryId: territory } } },
      }).then(async (s) => (await setSupplierMin(s.id, 5000), s));
    supplierId = (await mkSupplier(`API поставщик ${tag}`, `7${tag}1`, territoryId)).id;
    otherSupplierId = (await mkSupplier(`API чужой ${tag}`, `7${tag}2`, other.id)).id;
    const mk = async (sid: string, name: string, kind: "PIECE" | "KG", price: number, qty: number) => {
      const p = await db.product.create({ data: { supplierId: sid, name, units: { create: { kind, price } } }, include: { units: true } });
      await db.$transaction((tx) => applyStock(tx, { unitId: p.units[0].id, type: "INITIAL", qty }, actor));
      return { productId: p.id, unitId: p.units[0].id };
    };
    water = await mk(supplierId, "Вода API", "PIECE", 3000, 20);
    gift = await mk(supplierId, "Стакан API", "PIECE", 500, 5);
    chips = await mk(supplierId, "Чипсы API", "PIECE", 7000, 3);
    rice = await mk(supplierId, "Рис API", "KG", 12000, 50);
    await mk(otherSupplierId, "Чужой товар", "PIECE", 100, 5);
    await db.bonusPromotion.create({
      data: { supplierId, name: "5+1 API", triggerUnitId: water.unitId, triggerQty: 5, giftUnitId: gift.unitId, giftQty: 1, startsAt: new Date(Date.now() - 86400000), endsAt: new Date(Date.now() + 86400000) },
    });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("без магазина — 403 no_shop; без токена — 401", async () => {
    const { token } = await newUser();
    const r = await call(suppliers, "GET", "/shop/suppliers", { token });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("no_shop");
    expect((await call(suppliers, "GET", "/shop/suppliers")).status).toBe(401);
  });

  it("поставщики: только доступные по территории, с условиями заказа", async () => {
    const { token } = await newShop();
    const r = await call(suppliers, "GET", "/shop/suppliers", { token });
    expect(r.status).toBe(200);
    const ids = r.body.suppliers.map((s: { id: string }) => s.id);
    expect(ids).toContain(supplierId);
    expect(ids).not.toContain(otherSupplierId);
    expect(r.body.suppliers.find((s: { id: string }) => s.id === supplierId)).toMatchObject({ minOrderTotal: 5000, ordersDisabled: false, deliveryDates: null });
  });

  it("каталог: товары с ценой и остатком, страницы, акции; чужой поставщик — 404", async () => {
    const { token } = await newShop();
    const r = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog`, { token, params: { id: supplierId }, lang: "uz" });
    expect(r.status).toBe(200);
    expect(r.body.products).toHaveLength(4);
    const w = r.body.products.find((p: { id: string }) => p.id === water.productId);
    expect(w.units[0]).toMatchObject({ id: water.unitId, price: 3000, available: 20, fraction: false, minOrderQty: 0 });
    expect(w.units[0].label).not.toMatch(/[А-Яа-я]/);
    expect(r.body.products.find((p: { id: string }) => p.id === rice.productId).units[0].fraction).toBe(true);
    expect(r.body.promotions[0]).toMatchObject({ triggerUnitId: water.unitId, triggerQty: 5, giftQty: 1, giftName: "Стакан API" });
    expect(r.body.supplier.id).toBe(supplierId);
    expect(r.body.nextCursor).toBeNull();

    const p1 = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog?limit=3`, { token, params: { id: supplierId } });
    expect(p1.body.products).toHaveLength(3);
    const p2 = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog?limit=3&cursor=${p1.body.nextCursor}`, { token, params: { id: supplierId } });
    expect(p2.body.products).toHaveLength(1);
    expect(p2.body.nextCursor).toBeNull();
    expect(p2.body.categories).toBeUndefined();
    expect(new Set([...p1.body.products, ...p2.body.products].map((p: { id: string }) => p.id)).size).toBe(4);

    const q = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog?q=${encodeURIComponent("чипс")}`, { token, params: { id: supplierId } });
    expect(q.body.products.map((p: { id: string }) => p.id)).toEqual([chips.productId]);

    expect((await call(catalog, "GET", `/shop/suppliers/${otherSupplierId}/catalog`, { token, params: { id: otherSupplierId } })).status).toBe(404);
    expect((await call(product, "GET", `/shop/products/${water.productId}`, { token, params: { id: water.productId } })).body.product.name).toBe("Вода API");
  });

  it("каталог ?since=: только изменившиеся товары и список всех видимых", async () => {
    const { token } = await newShop();
    const p = await db.product.create({ data: { supplierId, name: `Сок API ${tag}`, units: { create: { kind: "PIECE", price: 9000 } } }, include: { units: true } });
    const first = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog`, { token, params: { id: supplierId } });
    const since = encodeURIComponent(first.body.serverTime);
    const none = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog?since=${since}`, { token, params: { id: supplierId } });
    expect(none.body.products).toHaveLength(0);
    expect(none.body.visibleIds).toContain(p.id);

    // Приход на склад меняет остаток — товар попадает в изменения
    await db.$transaction((tx) => applyStock(tx, { unitId: p.units[0].id, type: "INCOME", qty: 4 }, actor));
    const changed = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog?since=${since}`, { token, params: { id: supplierId } });
    expect(changed.body.products.map((x: { id: string }) => x.id)).toEqual([p.id]);
    expect(changed.body.products[0].units[0].available).toBe(4);

    // Снятый с продажи товар исчезает из списка видимых
    await db.product.update({ where: { id: p.id }, data: { archivedAt: new Date() } });
    const gone = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog?since=${since}`, { token, params: { id: supplierId } });
    expect(gone.body.visibleIds).not.toContain(p.id);
    expect(gone.body.products).toHaveLength(0);
    expect((await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog?since=abc`, { token, params: { id: supplierId } })).status).toBe(400);
  });

  it("избранное: добавить и убрать, повтор ничего не ломает", async () => {
    const { token } = await newShop();
    for (let i = 0; i < 2; i++) expect((await call(favorite, "PUT", `/shop/favorites/${chips.productId}`, { token, params: { productId: chips.productId } })).status).toBe(200);
    const c = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog`, { token, params: { id: supplierId } });
    expect(c.body.favoriteIds).toEqual([chips.productId]);
    await call(unfavorite, "DELETE", `/shop/favorites/${chips.productId}`, { token, params: { productId: chips.productId } });
    const c2 = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog`, { token, params: { id: supplierId } });
    expect(c2.body.favoriteIds).toEqual([]);
  });

  it("корзина: количество задаётся целиком, повтор не удваивает; больше остатка — урезается", async () => {
    const { token } = await newShop();
    const items = [
      { supplierId, unitId: water.unitId, qty: 5 },
      { supplierId, unitId: chips.unitId, qty: 10 },
      { supplierId, unitId: rice.unitId, qty: 1.5 },
      { supplierId, unitId: "nope", qty: 1 },
    ];
    const r1 = await call(putCart, "PUT", "/shop/cart", { token, body: { items } });
    expect(r1.status).toBe(200);
    expect(r1.body.results.map((x: { ok: boolean }) => x.ok)).toEqual([true, true, true, false]);
    expect(r1.body.results[1]).toMatchObject({ qty: 3, clamped: true });
    expect(r1.body.results[3].error).toBeTruthy();
    // Тот же запрос ещё раз (приложение не получило ответ и повторило)
    const r2 = await call(putCart, "PUT", "/shop/cart", { token, body: { items } });
    const cart = r2.body.carts[0];
    expect(cart.items.map((i: { qty: number }) => i.qty)).toEqual([5, 3, 1.5]);
    expect(cart.total).toBe(5 * 3000 + 3 * 7000 + 1.5 * 12000);
    expect(cart.bonuses).toEqual([expect.objectContaining({ name: "Стакан API", qty: 1 })]);
    expect(cart.blockers).toEqual([]);
    expect(cart.payment).toMatchObject({ balance: 0 });

    // qty 0 убирает позицию; корзина ниже минимальной суммы поставщика
    const r3 = await call(putCart, "PUT", "/shop/cart", { token, body: { items: [{ supplierId, unitId: water.unitId, qty: 1 }, { supplierId, unitId: chips.unitId, qty: 0 }, { supplierId, unitId: rice.unitId, qty: 0 }] } });
    expect(r3.body.carts[0].items).toHaveLength(1);
    expect(r3.body.carts[0].blockers).toEqual(["below_min_total"]);
    const g = await call(getCart, "GET", "/shop/cart", { token });
    expect(g.body.carts[0].total).toBe(3000);
    expect(g.body.checkoutDefaults.deliveryAddress).toBe("ул. Тестовая, 1");
    const d = await call(clearCart, "DELETE", `/shop/cart?supplierId=${supplierId}`, { token });
    expect(d.body).toMatchObject({ removed: 1, carts: [] });
    expect((await call(putCart, "PUT", "/shop/cart", { token, body: { items: [] } })).status).toBe(400);
  });

  it("оформление: без ключа — 400; с ключом — заказ и резерв; повтор с тем же ключом — тот же заказ", async () => {
    const { token, shop, user } = await newShop();
    await call(putCart, "PUT", "/shop/cart", { token, body: { items: [{ supplierId, unitId: water.unitId, qty: 5 }] } });
    const before = await avail(water.unitId);

    const noKey = await call(placeOrder, "POST", "/shop/orders", { token, body: checkoutBody() });
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.code).toBe("idempotency_key_required");
    const badPhone = await call(placeOrder, "POST", "/shop/orders", { token, key: `k-${tag}-bad`, body: { ...checkoutBody(), contactPhone: "123" } });
    expect(badPhone.body.error.fields.contactPhone).toBeDefined();

    const key = `k-${tag}-order-1`;
    const r = await call(placeOrder, "POST", "/shop/orders", { token, key, body: checkoutBody() });
    expect(r.status).toBe(201);
    expect(r.body.order).toMatchObject({ status: "PLACED", total: 15000, contactPhone: "+998901234567" });
    expect(r.body.order.number).toBeGreaterThan(0);
    expect(r.body.order.items.map((i: { kind: string }) => i.kind)).toEqual(["REGULAR", "BONUS"]);
    expect(r.body.order.can).toMatchObject({ cancel: true, requestCancel: false });
    expect(await avail(water.unitId)).toBe(before - 5);
    // Журнал остатков знает, кто оформил (сессия из токена)
    const move = await db.stockMovement.findFirst({ where: { relatedId: r.body.order.id, type: "RESERVE" } });
    expect(move?.userId).toBe(user.id);
    expect(await db.auditLog.count({ where: { entityId: r.body.order.id, action: "place", actorUserId: user.id } })).toBe(1);

    // Ответ потерялся — приложение повторяет запрос с тем же ключом
    const again = await call(placeOrder, "POST", "/shop/orders", { token, key, body: checkoutBody() });
    expect(again.status).toBe(201);
    expect(again.replay).toBe("true");
    expect(again.body.order.id).toBe(r.body.order.id);
    expect(await db.order.count({ where: { shopId: shop.id, status: { not: "DRAFT" } } })).toBe(1);
    expect(await avail(water.unitId)).toBe(before - 5);
    // Тот же ключ на другом адресе — ошибка клиента
    const reused = await call(cancelOrder, "POST", `/shop/orders/${r.body.order.id}/cancel`, { token, key, body: { reason: "тест" }, params: { id: r.body.order.id } });
    expect(reused.body.error.code).toBe("idempotency_key_reused");
    // Пустая корзина с новым ключом — отказ, который можно показать человеку
    const empty = await call(placeOrder, "POST", "/shop/orders", { token, key: `k-${tag}-order-2`, body: checkoutBody() });
    expect(empty.status).toBe(422);
    expect(empty.body.error.code).toBe("rejected");
  });

  it("цена изменилась во время оформления — 409 cart_changed с обновлённой корзиной; потом оформляется", async () => {
    const { token } = await newShop();
    await call(putCart, "PUT", "/shop/cart", { token, body: { items: [{ supplierId, unitId: rice.unitId, qty: 2 }] } });
    await db.productUnit.update({ where: { id: rice.unitId }, data: { price: 13000 } });
    const key = `k-${tag}-changed`;
    const r = await call(placeOrder, "POST", "/shop/orders", { token, key, body: checkoutBody() });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("cart_changed");
    expect(r.body.error.changes).toHaveLength(1);
    expect(r.body.error.carts[0].items[0]).toMatchObject({ price: 13000, priceChanged: false });
    // Отказ не запоминается: тем же ключом можно оформить после подтверждения
    const ok = await call(placeOrder, "POST", "/shop/orders", { token, key, body: checkoutBody() });
    expect(ok.status).toBe(201);
    expect(ok.body.order.total).toBe(26000);
    await db.productUnit.update({ where: { id: rice.unitId }, data: { price: 12000 } });
  });

  it("сотрудник магазина собирает корзину, но оформить и видеть долги не может", async () => {
    const { token } = await newShop("STAFF");
    const r = await call(putCart, "PUT", "/shop/cart", { token, body: { items: [{ supplierId, unitId: water.unitId, qty: 2 }] } });
    expect(r.body.carts[0].blockers).toEqual(["owner_only"]);
    expect(r.body.carts[0].payment).toBeNull();
    const o = await call(placeOrder, "POST", "/shop/orders", { token, key: `k-${tag}-staff`, body: checkoutBody() });
    expect(o.status).toBe(403);
    expect(o.body.error.code).toBe("owner_only");
    expect((await call(debts, "GET", "/shop/debts", { token })).status).toBe(403);
  });

  it("заказы: список, изменения с ?since=, чужой заказ не виден; отмена возвращает резерв", async () => {
    const a = await newShop();
    const b = await newShop();
    await call(putCart, "PUT", "/shop/cart", { token: a.token, body: { items: [{ supplierId, unitId: water.unitId, qty: 2 }] } });
    const before = await avail(water.unitId);
    const placed = await call(placeOrder, "POST", "/shop/orders", { token: a.token, key: `k-${tag}-list`, body: { ...checkoutBody(), comment: "после обеда" } });
    const id = placed.body.order.id as string;

    const list = await call(listOrders, "GET", "/shop/orders?filter=active", { token: a.token });
    expect(list.body).toMatchObject({ activeCount: 1, nextCursor: null });
    expect(list.body.orders[0]).toMatchObject({ id, status: "PLACED", total: 6000, itemsCount: 1, closed: false });
    expect((await call(listOrders, "GET", "/shop/orders", { token: b.token })).body.orders).toHaveLength(0);
    expect((await call(getOrder, "GET", `/shop/orders/${id}`, { token: b.token, params: { id } })).status).toBe(404);

    const detail = await call(getOrder, "GET", `/shop/orders/${id}`, { token: a.token, params: { id }, lang: "uz" });
    expect(detail.body.order).toMatchObject({ comment: "после обеда", qrPayload: null, receipt: null });
    expect(detail.body.order.events).toHaveLength(1);
    expect(detail.body.order.statusText).not.toMatch(/[А-Яа-я]/);

    const since = encodeURIComponent(list.body.serverTime);
    expect((await call(listOrders, "GET", `/shop/orders?since=${since}`, { token: a.token })).body.orders).toHaveLength(0);
    expect((await call(cancelOrder, "POST", `/shop/orders/${id}/cancel`, { token: a.token, body: {}, params: { id } })).status).toBe(400);
    const c = await call(cancelOrder, "POST", `/shop/orders/${id}/cancel`, { token: a.token, key: `k-${tag}-cancel`, body: { reason: "передумали" }, params: { id } });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ result: "cancelled", order: { status: "CANCELLED_BY_SHOP", cancelReason: "передумали", closed: true } });
    expect(await avail(water.unitId)).toBe(before);
    // Повтор отмены с тем же ключом — тот же ответ, без ошибки «уже отменён»
    const c2 = await call(cancelOrder, "POST", `/shop/orders/${id}/cancel`, { token: a.token, key: `k-${tag}-cancel`, body: { reason: "передумали" }, params: { id } });
    expect(c2.replay).toBe("true");
    expect(c2.body.result).toBe("cancelled");
    const changed = await call(listOrders, "GET", `/shop/orders?since=${since}`, { token: a.token });
    expect(changed.body.orders.map((o: { id: string }) => o.id)).toEqual([id]);
    // Без ключа повторная отмена — понятный отказ
    const c3 = await call(cancelOrder, "POST", `/shop/orders/${id}/cancel`, { token: a.token, body: { reason: "ещё раз" }, params: { id } });
    expect(c3.status).toBe(422);

    // Повторить заказ: товары снова в корзине
    const rep = await call(repeatOrder, "POST", `/shop/orders/${id}/repeat`, { token: a.token, params: { id } });
    expect(rep.body).toMatchObject({ added: 1, notes: [], supplierId });
    expect(rep.body.carts[0].items[0]).toMatchObject({ unitId: water.unitId, qty: 2 });
  });

  it("заказ в пути: QR для получения и запрос отмены вместо отмены", async () => {
    const { token } = await newShop();
    await call(putCart, "PUT", "/shop/cart", { token, body: { items: [{ supplierId, unitId: water.unitId, qty: 2 }] } });
    const placed = await call(placeOrder, "POST", "/shop/orders", { token, key: `k-${tag}-transit`, body: checkoutBody() });
    const id = placed.body.order.id as string;
    await db.order.update({ where: { id }, data: { status: "IN_TRANSIT", qrToken: `QR${tag}ABC`, inTransitAt: new Date() } });
    const d = await call(getOrder, "GET", `/shop/orders/${id}`, { token, params: { id } });
    expect(d.body.order.qrPayload).toBe(`B2B-ORDER:QR${tag}ABC`);
    expect(d.body.order.can).toMatchObject({ cancel: false, requestCancel: true });
    const c = await call(cancelOrder, "POST", `/shop/orders/${id}/cancel`, { token, body: { reason: "закрыты" }, params: { id } });
    expect(c.body).toMatchObject({ result: "requested", order: { status: "NEEDS_CONFIRMATION", cancelRequestReason: "закрыты" } });
  });

  it("долги: счёт у поставщика с операциями — только владельцу", async () => {
    const { token, shop } = await newShop();
    const account = await db.shopAccount.create({ data: { shopId: shop.id, supplierId, balance: 40000, creditAllowed: true, creditLimit: 100000, paymentTermDays: 7 } });
    await db.debtEntry.create({ data: { accountId: account.id, type: "ORDER_CHARGE", amount: 40000, balanceAfter: 40000, occurredAt: new Date(Date.now() - 10 * 86400000) } });
    const r = await call(debts, "GET", "/shop/debts", { token });
    expect(r.status).toBe(200);
    expect(r.body.totalDebt).toBe(40000);
    expect(r.body.accounts[0]).toMatchObject({ supplierId, balance: 40000, creditLimit: 100000, paymentTermDays: 7, overdueAmount: 40000 });
    expect(r.body.accounts[0].overdueDays).toBeGreaterThanOrEqual(2);
    expect(r.body.accounts[0].entries[0]).toMatchObject({ type: "ORDER_CHARGE", amount: 40000 });
    // Просроченный долг блокирует кредит: в корзине видно, сколько нужно оплатить
    const cart = await call(putCart, "PUT", "/shop/cart", { token, body: { items: [{ supplierId, unitId: water.unitId, qty: 2 }] } });
    expect(cart.body.carts[0].payment).toMatchObject({ balance: 40000, creditAllowed: true });
  });

  it("заблокированный магазин: каталог закрыт, заказы видны", async () => {
    const { token, shop } = await newShop();
    await db.shop.update({ where: { id: shop.id }, data: { isBlocked: true } });
    const c = await call(catalog, "GET", `/shop/suppliers/${supplierId}/catalog`, { token, params: { id: supplierId } });
    expect(c.status).toBe(403);
    expect(c.body.error.code).toBe("shop_blocked");
    expect((await call(suppliers, "GET", "/shop/suppliers", { token })).body.suppliers).toEqual([]);
    expect((await call(listOrders, "GET", "/shop/orders", { token })).status).toBe(200);
    const put = await call(putCart, "PUT", "/shop/cart", { token, body: { items: [{ supplierId, unitId: water.unitId, qty: 1 }] } });
    expect(put.body.results[0].ok).toBe(false);
  });

  it("старые ключи повторной отправки удаляются", async () => {
    const { user } = await newUser();
    await db.apiIdempotency.create({ data: { userId: user.id, key: `old-${tag}`, scope: "POST /x", status: 200, response: {}, createdAt: new Date(Date.now() - 8 * 86400000) } });
    await db.apiIdempotency.create({ data: { userId: user.id, key: `new-${tag}`, scope: "POST /x", status: 200, response: {} } });
    expect(await purgeIdempotency()).toBeGreaterThanOrEqual(1);
    expect(await db.apiIdempotency.findMany({ where: { userId: user.id }, select: { key: true } })).toEqual([{ key: `new-${tag}` }]);
  });
});
