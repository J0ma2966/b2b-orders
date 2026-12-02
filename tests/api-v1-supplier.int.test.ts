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
import { addToCart, checkout } from "@/lib/orders";
import { confirmDelivery, reportProblem, requestCancel, startDelivery } from "@/lib/delivery";
import { applyStock } from "@/lib/stock";
import { GET as listOrders } from "@/app/api/v1/supplier/orders/route";
import { GET as getOrder } from "@/app/api/v1/supplier/orders/[id]/route";
import { POST as setStatus } from "@/app/api/v1/supplier/orders/[id]/status/route";
import { PUT as setCourier } from "@/app/api/v1/supplier/orders/[id]/courier/route";
import { POST as cancelRequest } from "@/app/api/v1/supplier/orders/[id]/cancel-request/route";
import { POST as resolve } from "@/app/api/v1/supplier/orders/[id]/problem/route";
import { POST as addItem } from "@/app/api/v1/supplier/orders/[id]/items/route";
import { DELETE as removeItem } from "@/app/api/v1/supplier/orders/[id]/items/[itemId]/route";
import { POST as bulk } from "@/app/api/v1/supplier/orders/bulk/route";
import { GET as couriers } from "@/app/api/v1/supplier/couriers/route";

// Мобильное API, шаг 4 (часть 1): поставщик — заказы, доставщики, решения по отмене и проблемам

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
let extraUnitId = "";
let owner = { id: "", token: "" };
let courier = { id: "", token: "" };
const place = { paymentMethod: "CASH" as const, deliveryAddress: "ул. Тестовая, 1", contactName: "Тест", contactPhone: "+998901234567" };

async function newUser(name: string) {
  const user = await db.user.create({ data: { phone: `+99897${tag}${String(n++).padStart(2, "0")}`, fullName: name, passwordHash: await hashPassword("x-password-1") } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { id: user.id, token };
}

// Новый оформленный заказ (статус PLACED)
async function placedOrder(qty = 2) {
  const shop = await db.shop.create({ data: { name: `Лавка API ${tag}-${n++}`, phone: "+998901234567", address: "ул. Тестовая, 1", lat: 41.3, lng: 69.2, contactName: "Тест", territoryId } });
  await addToCart(shop, supplierId, unitId, qty);
  const r = await checkout(shop, supplierId, place);
  if (!r.placed) throw new Error("not placed");
  const order = await db.order.findUniqueOrThrow({ where: { id: r.orderId }, include: { items: true } });
  return { shop, order, id: order.id, params: { id: order.id } };
}

const status = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).status;
const act = (id: string, action: string, reason?: string) => call(setStatus, "POST", `/supplier/orders/${id}/status`, { token: owner.token, params: { id }, body: { action, reason } });
const assign = (id: string, courierId: string | null, makeReady = false) => call(setCourier, "PUT", `/supplier/orders/${id}/courier`, { token: owner.token, params: { id }, body: { courierId, makeReady } });
const reserved = async (u = unitId) => Number((await db.productUnit.findUniqueOrThrow({ where: { id: u } })).reservedQty);

describe.skipIf(!enabled)("API v1: поставщик, заказы", () => {
  beforeAll(async () => {
    territoryId = (await db.territory.create({ data: { name: `API район поставщика ${tag}`, type: "DISTRICT" } })).id;
    const s = await db.supplier.create({
      data: { legalName: `API кабинет ${tag}`, displayName: `API кабинет ${tag}`, inn: `5${tag}1`, legalAddress: "-", phone: "+998900000005", email: "k@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE", territories: { create: { territoryId } } },
    });
    supplierId = s.id;
    owner = await newUser("API владелец");
    courier = await newUser("API развозчик");
    await db.supplierMember.create({ data: { supplierId, userId: owner.id, role: "OWNER" } });
    await db.supplierMember.create({ data: { supplierId, userId: courier.id, role: "COURIER" } });
    const mk = async (name: string, price: number) => {
      const p = await db.product.create({ data: { supplierId, name, units: { create: { kind: "PIECE", price } } }, include: { units: true } });
      await db.$transaction((tx) => applyStock(tx, { unitId: p.units[0].id, type: "INITIAL", qty: 500 }, actor));
      return p.units[0].id;
    };
    unitId = await mk("Чай API", 2000);
    extraUnitId = await mk("Сахар API", 700);
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("доступ: без токена 401, доставщик и посторонний 403, непроверенный поставщик 403", async () => {
    expect((await call(listOrders, "GET", "/supplier/orders")).status).toBe(401);
    const r = await call(listOrders, "GET", "/supplier/orders", { token: courier.token, lang: "uz" });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("not_supplier");
    expect(r.body.error.message).not.toMatch(/[А-Яа-я]/);
    const stranger = await newUser("Посторонний");
    expect((await call(listOrders, "GET", "/supplier/orders", { token: stranger.token })).body.error.code).toBe("not_supplier");
    const pending = await db.supplier.create({ data: { legalName: "-", displayName: `API новый ${tag}`, inn: `5${tag}2`, legalAddress: "-", phone: "+998900000006", email: "n@t.uz", contactPerson: "-", officeAddress: "-", status: "PENDING" } });
    const boss = await newUser("Новый владелец");
    await db.supplierMember.create({ data: { supplierId: pending.id, userId: boss.id, role: "OWNER" } });
    expect((await call(listOrders, "GET", "/supplier/orders", { token: boss.token })).body.error.code).toBe("supplier_inactive");
  });

  it("список: фильтры, поиск, страницы, доставщики; чужой заказ не виден", async () => {
    const a = await placedOrder(3);
    const b = await placedOrder(1);
    const r = await call(listOrders, "GET", "/supplier/orders?filter=PLACED", { token: owner.token, lang: "uz" });
    expect(r.status).toBe(200);
    const ids = r.body.orders.map((o: { id: string }) => o.id);
    expect(ids).toEqual(expect.arrayContaining([a.id, b.id]));
    const row = r.body.orders.find((o: { id: string }) => o.id === a.id);
    expect(row).toMatchObject({ status: "PLACED", total: 6000, itemsCount: 1, courier: null, shopDebt: null, overLimit: 0, can: { accept: true, reject: true, ready: false, assignCourier: false, editForced: true } });
    expect(row.shop).toMatchObject({ id: a.shop.id, name: a.shop.name });
    expect(row.statusText).not.toMatch(/[А-Яа-я]/);
    expect(r.body.counts.placed).toBeGreaterThanOrEqual(2);
    expect(r.body.couriers).toMatchObject([{ id: courier.id, role: "COURIER", activeOrders: 0, me: false }]);

    const byNumber = await call(listOrders, "GET", `/supplier/orders?filter=all&q=${a.order.number}`, { token: owner.token });
    expect(byNumber.body.orders.map((o: { id: string }) => o.id)).toEqual([a.id]);
    const byShop = await call(listOrders, "GET", `/supplier/orders?filter=all&q=${encodeURIComponent(b.shop.name.toLowerCase())}`, { token: owner.token });
    expect(byShop.body.orders.map((o: { id: string }) => o.id)).toEqual([b.id]);

    const p1 = await call(listOrders, "GET", "/supplier/orders?filter=PLACED&limit=1", { token: owner.token });
    expect(p1.body.orders).toHaveLength(1);
    const p2 = await call(listOrders, "GET", `/supplier/orders?filter=PLACED&limit=1&cursor=${p1.body.nextCursor}`, { token: owner.token });
    expect(p2.body.orders[0].id).not.toBe(p1.body.orders[0].id);
    expect(p2.body.couriers).toBeUndefined();

    // Сверка: только изменившиеся с прошлого раза
    const since = encodeURIComponent(r.body.serverTime);
    expect((await call(listOrders, "GET", `/supplier/orders?filter=all&since=${since}`, { token: owner.token })).body.orders).toHaveLength(0);
    await act(a.id, "accept");
    expect((await call(listOrders, "GET", `/supplier/orders?filter=all&since=${since}`, { token: owner.token })).body.orders.map((o: { id: string }) => o.id)).toEqual([a.id]);

    // Заказ другого поставщика
    const other = await db.supplier.create({ data: { legalName: "-", displayName: `API сосед ${tag}`, inn: `5${tag}3`, legalAddress: "-", phone: "+998900000007", email: "o@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE" } });
    const boss = await newUser("Сосед");
    await db.supplierMember.create({ data: { supplierId: other.id, userId: boss.id, role: "OWNER" } });
    expect((await call(getOrder, "GET", `/supplier/orders/${a.id}`, { token: boss.token, params: a.params })).status).toBe(404);
    expect((await call(setStatus, "POST", `/supplier/orders/${b.id}/status`, { token: boss.token, params: b.params, body: { action: "accept" } })).status).toBe(404);
    expect(await status(b.id)).toBe("PLACED");
  });

  it("заказ целиком и основной цикл: принять, готов, назначить; повтор ничего не меняет", async () => {
    const a = await placedOrder(2);
    const one = await call(getOrder, "GET", `/supplier/orders/${a.id}`, { token: owner.token, params: a.params });
    expect(one.body.order).toMatchObject({ status: "PLACED", deliveryAddress: "ул. Тестовая, 1", payment: { balance: 0, creditAllowed: false, required: 4000 }, receipt: null, suggestedCourierId: null });
    expect(one.body.order.items).toMatchObject([{ name: "Чай API", price: 2000, qty: 2, lineTotal: 4000, kind: "REGULAR" }]);
    expect(one.body.order.events.length).toBeGreaterThan(0);

    const acc = await act(a.id, "accept");
    expect(acc.status).toBe(200);
    expect(acc.body).toMatchObject({ already: false, order: { status: "ACCEPTED", can: { accept: false, assemble: true, ready: true, cancel: true } } });
    const again = await act(a.id, "accept");
    expect(again.body.already).toBe(true);
    expect(await db.orderEvent.count({ where: { orderId: a.id, toStatus: "ACCEPTED" } })).toBe(1);
    expect(await db.auditLog.count({ where: { entityId: a.id, action: "status.accept", actorUserId: owner.id } })).toBe(1);

    // «Готов» из «Принят» — сборка тем же шагом
    const ready = await act(a.id, "ready");
    expect(ready.body.order).toMatchObject({ status: "READY", can: { assignCourier: true } });
    expect((await act(a.id, "ready")).body.already).toBe(true);
    // Действие не по порядку — отказ
    const wrong = await act(a.id, "accept");
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.code).toBe("rejected");

    const as1 = await assign(a.id, courier.id);
    expect(as1.body.order).toMatchObject({ status: "ASSIGNED", courier: { id: courier.id, name: "API развозчик" } });
    await assign(a.id, courier.id);
    expect(await db.orderEvent.count({ where: { orderId: a.id, type: "courier.assigned" } })).toBe(1);
    expect((await call(couriers, "GET", "/supplier/couriers", { token: owner.token })).body.couriers[0].activeOrders).toBeGreaterThanOrEqual(1);
    const un = await assign(a.id, null);
    expect(un.body.order).toMatchObject({ status: "READY", courier: null });
    expect((await assign(a.id, "nobody")).status).toBe(422);

    // «Готов и назначить» одним запросом
    const b = await placedOrder(1);
    await act(b.id, "accept");
    expect((await assign(b.id, courier.id, true)).body.order.status).toBe("ASSIGNED");
  });

  it("отклонить и отменить — только с причиной, резерв возвращается", async () => {
    const before = await reserved();
    const a = await placedOrder(5);
    expect(await reserved()).toBe(before + 5);
    const noReason = await act(a.id, "reject");
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.fields.reason).toBeTruthy();
    const r = await act(a.id, "reject", "Нет машины");
    expect(r.body.order).toMatchObject({ status: "REJECTED", closed: true, cancelReason: "Нет машины" });
    expect((await act(a.id, "reject", "Нет машины")).body.already).toBe(true);
    expect(await reserved()).toBe(before);

    const b = await placedOrder(1);
    await act(b.id, "accept");
    expect((await act(b.id, "cancel", "Товар повреждён")).body.order.status).toBe("CANCELLED_BY_SUPPLIER");
    expect(await reserved()).toBe(before);
  });

  it("позиция от поставщика: нужен ключ, повтор не добавляет вторую, удаление возвращает резерв", async () => {
    const a = await placedOrder(1);
    const url = `/supplier/orders/${a.id}/items`;
    const before = await reserved(extraUnitId);
    expect((await call(addItem, "POST", url, { token: owner.token, params: a.params, body: { unitId: extraUnitId, qty: 3 } })).status).toBe(400);
    const key = `f-${tag}-${n++}`;
    const r1 = await call(addItem, "POST", url, { token: owner.token, params: a.params, key, body: { unitId: extraUnitId, qty: 3 } });
    expect(r1.status).toBe(201);
    expect(r1.body.order.total).toBe(2000 + 2100);
    const forced = r1.body.order.items.find((i: { kind: string }) => i.kind === "FORCED");
    expect(forced).toMatchObject({ name: "Сахар API", qty: 3 });
    const r2 = await call(addItem, "POST", url, { token: owner.token, params: a.params, key, body: { unitId: extraUnitId, qty: 3 } });
    expect(r2.replay).toBe("true");
    expect(await db.orderItem.count({ where: { orderId: a.id } })).toBe(2);
    expect(await reserved(extraUnitId)).toBe(before + 3);

    const del = () => call(removeItem, "DELETE", `${url}/${forced.id}`, { token: owner.token, params: { id: a.id, itemId: forced.id } });
    const d1 = await del();
    expect(d1.body.order.items).toHaveLength(1);
    expect(d1.body.order.total).toBe(2000);
    expect((await del()).status).toBe(200);
    expect(await reserved(extraUnitId)).toBe(before);
    // Обычную позицию магазина убрать нельзя
    const own = a.order.items[0].id;
    expect((await call(removeItem, "DELETE", `${url}/${own}`, { token: owner.token, params: { id: a.id, itemId: own } })).status).toBe(422);
  });

  it("запрос отмены от магазина и проблема доставщика: решение поставщика", async () => {
    const mk = async () => {
      const a = await placedOrder(2);
      await act(a.id, "accept");
      await assign(a.id, courier.id, true);
      await startDelivery(courier.id, a.id);
      return a;
    };
    // Магазин просит отмену — отказ, доставка продолжается
    const a = await mk();
    await requestCancel(a.shop.id, a.id, "передумали");
    const view = await call(getOrder, "GET", `/supplier/orders/${a.id}`, { token: owner.token, params: a.params });
    expect(view.body.order).toMatchObject({ status: "NEEDS_CONFIRMATION", cancelRequestReason: "передумали", can: { decideCancelRequest: true } });
    const key = `c-${tag}-${n++}`;
    const url = `/supplier/orders/${a.id}/cancel-request`;
    const no = await call(cancelRequest, "POST", url, { token: owner.token, params: a.params, key, body: { approve: false, comment: "Уже подъезжаем" } });
    expect(no.body.order.status).toBe("IN_TRANSIT");
    expect((await call(cancelRequest, "POST", url, { token: owner.token, params: a.params, key, body: { approve: false, comment: "Уже подъезжаем" } })).replay).toBe("true");
    // Запроса больше нет — отказ
    expect((await call(cancelRequest, "POST", url, { token: owner.token, params: a.params, body: { approve: true } })).status).toBe(422);
    await requestCancel(a.shop.id, a.id, "точно не надо");
    expect((await call(cancelRequest, "POST", url, { token: owner.token, params: a.params, body: { approve: true } })).body.order).toMatchObject({ status: "CANCELLED_BY_SHOP", closed: true });

    // Проблема при доставке: вернуть на склад
    const b = await mk();
    await reportProblem(courier.id, b.id, { reason: "CLOSED", note: null });
    const purl = `/supplier/orders/${b.id}/problem`;
    const pv = await call(getOrder, "GET", `/supplier/orders/${b.id}`, { token: owner.token, params: b.params });
    expect(pv.body.order).toMatchObject({ status: "DELIVERY_PROBLEM", problemReason: "CLOSED", can: { resolveProblem: true } });
    expect((await call(resolve, "POST", purl, { token: owner.token, params: b.params, body: { resolution: "nope" } })).status).toBe(400);
    expect((await call(resolve, "POST", purl, { token: owner.token, params: b.params, body: { resolution: "cancel" } })).status).toBe(422);
    const back = await call(resolve, "POST", purl, { token: owner.token, params: b.params, body: { resolution: "back_to_ready", comment: "Завтра" } });
    expect(back.body.order).toMatchObject({ status: "READY", courier: null });

    // Полученный заказ: итог приёмки виден поставщику
    const c = await mk();
    await confirmDelivery(courier.id, c.id, { items: c.order.items.map((i) => ({ id: i.id, delivered: 2, accepted: 2 })), received: 4000, method: "CASH", qr: (await db.order.findUniqueOrThrow({ where: { id: c.id } })).qrToken! });
    const done = await call(getOrder, "GET", `/supplier/orders/${c.id}`, { token: owner.token, params: c.params });
    expect(done.body.order).toMatchObject({ status: "COMPLETED", receipt: { receivedAmount: 4000, receivedMethod: "CASH", orderDebt: 0 }, payment: { required: null } });
  });

  it("несколько заказов одним действием: что не получилось — с причиной", async () => {
    const a = await placedOrder(1);
    const b = await placedOrder(1);
    const c = await placedOrder(1);
    await act(c.id, "reject", "Не возим");
    const ids = [a.id, b.id, c.id, "nope"];
    const r = await call(bulk, "POST", "/supplier/orders/bulk", { token: owner.token, body: { op: "accept", ids }, lang: "uz" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ done: 2, failed: 1 });
    const bad = r.body.results.find((x: { id: string }) => x.id === c.id);
    expect(bad).toMatchObject({ ok: false, status: "REJECTED" });
    expect(bad.error).not.toMatch(/[А-Яа-я]/);
    // Повтор: уже принятые не считаются ошибкой и второй раз не проводятся
    const again = await call(bulk, "POST", "/supplier/orders/bulk", { token: owner.token, body: { op: "accept", ids: [a.id, b.id] } });
    expect(again.body).toMatchObject({ done: 2, failed: 0 });
    expect(await db.orderEvent.count({ where: { orderId: a.id, toStatus: "ACCEPTED" } })).toBe(1);

    expect((await call(bulk, "POST", "/supplier/orders/bulk", { token: owner.token, body: { op: "assign", ids: [a.id] } })).status).toBe(400);
    await call(bulk, "POST", "/supplier/orders/bulk", { token: owner.token, body: { op: "ready", ids: [a.id, b.id] } });
    const as = await call(bulk, "POST", "/supplier/orders/bulk", { token: owner.token, body: { op: "assign", ids: [a.id, b.id], courierId: courier.id } });
    expect(as.body.results.map((x: { status: string }) => x.status)).toEqual(["ASSIGNED", "ASSIGNED"]);
  });
});
