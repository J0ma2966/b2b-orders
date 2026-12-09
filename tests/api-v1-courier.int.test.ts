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
import { addToCart, assignCourier, checkout, supplierOrderAction } from "@/lib/orders";
import { assignReplacement, createReplacement, decideReplacement } from "@/lib/replacements";
import { applyStock } from "@/lib/stock";
import { GET as deliveries } from "@/app/api/v1/courier/deliveries/route";
import { GET as delivery } from "@/app/api/v1/courier/deliveries/[id]/route";
import { POST as start } from "@/app/api/v1/courier/deliveries/[id]/start/route";
import { POST as confirm } from "@/app/api/v1/courier/deliveries/[id]/confirm/route";
import { POST as problem } from "@/app/api/v1/courier/deliveries/[id]/problem/route";
import { DELETE as resetRoute, PUT as putRoute } from "@/app/api/v1/courier/route/route";
import { GET as history } from "@/app/api/v1/courier/history/route";
import { GET as cash } from "@/app/api/v1/courier/cash/route";
import { GET as replacements } from "@/app/api/v1/courier/replacements/route";
import { POST as completeReplacement } from "@/app/api/v1/courier/replacements/[id]/complete/route";

// Мобильное API, шаг 3: доставщик — доставки на день, выезд, приёмка по QR, проблемы, маршрут, касса, замены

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
const place = { paymentMethod: "CASH" as const, deliveryAddress: "ул. Тестовая, 1", contactName: "Тест", contactPhone: "+998901234567" };

async function newUser(name = "API доставщик") {
  const user = await db.user.create({ data: { phone: `+99895${tag}${String(n++).padStart(2, "0")}`, fullName: name, passwordHash: await hashPassword("x-password-1") } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { user, token };
}

// У каждого теста свой доставщик: маршрут и касса не пересекаются
async function newCourier(role: "COURIER" | "OWNER" | "ADMIN" = "COURIER", delivers = false) {
  const { user, token } = await newUser();
  await db.supplierMember.create({ data: { supplierId, userId: user.id, role, delivers } });
  return { id: user.id, token };
}

// Заказ, назначенный доставщику (статус ASSIGNED)
async function assignedOrder(courierId: string, qty = 2) {
  const shop = await db.shop.create({ data: { name: `Точка API ${tag}-${n++}`, phone: "+998901234567", address: "ул. Тестовая, 1", lat: 41.3 + n / 1000, lng: 69.2, contactName: "Тест", territoryId } });
  await addToCart(shop, supplierId, unitId, qty);
  const r = await checkout(shop, supplierId, place);
  if (!r.placed) throw new Error("not placed");
  for (const a of ["accept", "assemble", "ready"] as const) await supplierOrderAction(supplierId, r.orderId, a, null, "SUPPLIER_ADMIN");
  await assignCourier(supplierId, r.orderId, courierId, "SUPPLIER_ADMIN");
  const order = await db.order.findUniqueOrThrow({ where: { id: r.orderId }, include: { items: true } });
  return { shop, order, params: { id: order.id } };
}

const stock = async () => {
  const u = await db.productUnit.findUniqueOrThrow({ where: { id: unitId } });
  return { physical: Number(u.physicalQty), reserved: Number(u.reservedQty) };
};

describe.skipIf(!enabled)("API v1: доставщик", () => {
  beforeAll(async () => {
    territoryId = (await db.territory.create({ data: { name: `API район доставки ${tag}`, type: "DISTRICT" } })).id;
    const s = await db.supplier.create({
      data: { legalName: `API доставка ${tag}`, displayName: `API доставка ${tag}`, inn: `6${tag}1`, legalAddress: "-", phone: "+998900000004", email: "c@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE", orderCutoffHour: null, territories: { create: { territoryId } } },
    });
    supplierId = s.id;
    const p = await db.product.create({ data: { supplierId, name: "Сок API", units: { create: { kind: "PIECE", price: 1000 } } }, include: { units: true } });
    unitId = p.units[0].id;
    await db.$transaction((tx) => applyStock(tx, { unitId, type: "INITIAL", qty: 500 }, actor));
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("раздел доставки: без токена 401, не доставщик 403, владелец — только если развозит сам", async () => {
    expect((await call(deliveries, "GET", "/courier/deliveries")).status).toBe(401);
    const stranger = await newUser();
    const r = await call(deliveries, "GET", "/courier/deliveries", { token: stranger.token, lang: "uz" });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("not_courier");
    expect(r.body.error.message).not.toMatch(/[А-Яа-я]/);
    const admin = await newCourier("ADMIN");
    expect((await call(deliveries, "GET", "/courier/deliveries", { token: admin.token })).body.error.code).toBe("not_courier");
    const owner = await newCourier("OWNER", true);
    const ok = await call(deliveries, "GET", "/courier/deliveries", { token: owner.token });
    expect(ok.status).toBe(200);
    // Владелец наличные никому не сдаёт
    expect(ok.body.cash.handsOver).toBe(false);
  });

  it("доставки на день: заказы с позициями, счётом магазина и кнопками; чужой заказ — 404", async () => {
    const me = await newCourier();
    const other = await newCourier();
    const a = await assignedOrder(me.id, 3);
    const foreign = await assignedOrder(other.id);
    const r = await call(deliveries, "GET", "/courier/deliveries", { token: me.token, lang: "uz" });
    expect(r.status).toBe(200);
    expect(r.body.today.map((d: { id: string }) => d.id)).toEqual([a.order.id]);
    const d = r.body.today[0];
    expect(d).toMatchObject({ status: "ASSIGNED", total: 3000, paymentMethod: "CASH", closed: false, receipt: null, can: { start: true, confirm: false, problem: false, notDelivered: false } });
    expect(d.items[0]).toMatchObject({ name: "Сок API", price: 1000, qty: 3, fraction: false, kind: "REGULAR", deliveredQty: null });
    expect(d.shop).toMatchObject({ id: a.shop.id, address: "ул. Тестовая, 1" });
    expect(d.account).toMatchObject({ balance: 0, creditAllowed: false });
    expect(d.statusText).not.toMatch(/[А-Яа-я]/);
    // QR магазина доставщику не отдаётся
    expect(JSON.stringify(r.body)).not.toContain(a.order.qrToken!);
    expect(r.body).toMatchObject({ manualOrder: false, later: [], replacements: [], cash: { handsOver: true, onHand: 0 } });
    expect(r.body.supplier.id).toBe(supplierId);

    const one = await call(delivery, "GET", `/courier/deliveries/${a.order.id}`, { token: me.token, params: a.params });
    expect(one.body.delivery.id).toBe(a.order.id);
    expect((await call(delivery, "GET", `/courier/deliveries/${foreign.order.id}`, { token: me.token, params: foreign.params })).status).toBe(404);
    expect((await call(start, "POST", `/courier/deliveries/${foreign.order.id}/start`, { token: me.token, params: foreign.params })).status).toBe(422);
    expect((await db.order.findUniqueOrThrow({ where: { id: foreign.order.id } })).status).toBe("ASSIGNED");
  });

  it("выезд и приёмка по QR: повтор запросов ничего не проводит второй раз", async () => {
    const me = await newCourier();
    const a = await assignedOrder(me.id, 4);
    const before = await stock();
    const s1 = await call(start, "POST", `/courier/deliveries/${a.order.id}/start`, { token: me.token, params: a.params });
    expect(s1.status).toBe(200);
    expect(s1.body).toMatchObject({ already: false, delivery: { status: "IN_TRANSIT", can: { start: false, confirm: true, problem: true, notDelivered: true } } });
    const s2 = await call(start, "POST", `/courier/deliveries/${a.order.id}/start`, { token: me.token, params: a.params });
    expect(s2.body.already).toBe(true);
    expect(await db.orderEvent.count({ where: { orderId: a.order.id, toStatus: "IN_TRANSIT" } })).toBe(1);

    const items = a.order.items.map((i) => ({ id: i.id, delivered: 4, accepted: 3 }));
    const url = `/courier/deliveries/${a.order.id}/confirm`;
    // Без QR, с чужим кодом — отказ, ничего не проведено
    expect((await call(confirm, "POST", url, { token: me.token, params: a.params, body: { items, received: 3000 } })).status).toBe(400);
    const wrong = await call(confirm, "POST", url, { token: me.token, params: a.params, body: { items, received: 3000, method: "CASH", qr: "AAAAAAAAAA" } });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.code).toBe("rejected");
    expect((await db.order.findUniqueOrThrow({ where: { id: a.order.id } })).status).toBe("IN_TRANSIT");

    const ok = await call(confirm, "POST", url, { token: me.token, params: a.params, body: { items, received: 3000, method: "CASH", qr: `B2B-ORDER:${a.order.qrToken}` } });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ already: false, status: "PARTIALLY_ACCEPTED", total: 3000, orderDebt: 0 });
    expect(ok.body.delivery).toMatchObject({ closed: true, account: null, receipt: { orderedTotal: 4000, receivedAmount: 3000, receivedMethod: "CASH", orderDebt: 0 } });
    expect(ok.body.delivery.items[0]).toMatchObject({ deliveredQty: 4, acceptedQty: 3 });
    // Продано 3, один вернулся в свободный остаток
    expect(await stock()).toEqual({ physical: before.physical - 3, reserved: before.reserved - 4 });

    // Ответ не дошёл, телефон отправил приёмку ещё раз
    const entries = await db.debtEntry.count({ where: { orderId: a.order.id } });
    const again = await call(confirm, "POST", url, { token: me.token, params: a.params, body: { items, received: 3000, method: "CASH", qr: a.order.qrToken } });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ already: true, status: "PARTIALLY_ACCEPTED" });
    expect(await db.debtEntry.count({ where: { orderId: a.order.id } })).toBe(entries);

    // Журнал: кто провёл приёмку
    const audit = await db.auditLog.findFirstOrThrow({ where: { entity: "Order", entityId: a.order.id, action: "delivery.confirm" } });
    expect(audit.actorUserId).toBe(me.id);
    expect(await db.auditLog.count({ where: { entity: "Order", entityId: a.order.id, action: "delivery.confirm" } })).toBe(1);

    // Касса и история
    const c = await call(cash, "GET", "/courier/cash", { token: me.token });
    expect(c.body).toMatchObject({ handsOver: true, onHand: 3000, today: 3000, todayOrders: 1 });
    expect(c.body.orders).toMatchObject([{ id: a.order.id, amount: 3000 }]);
    const h = await call(history, "GET", "/courier/history", { token: me.token });
    expect(h.body.deliveries).toMatchObject([{ id: a.order.id, status: "PARTIALLY_ACCEPTED", receivedAmount: 3000 }]);
    expect(h.body.nextCursor).toBeNull();
    expect((await call(deliveries, "GET", "/courier/deliveries", { token: me.token })).body.today).toEqual([]);
  });

  it("долг без разрешения поставщика не проходит", async () => {
    const me = await newCourier();
    const a = await assignedOrder(me.id, 2);
    await call(start, "POST", `/courier/deliveries/${a.order.id}/start`, { token: me.token, params: a.params });
    const items = a.order.items.map((i) => ({ id: i.id, delivered: 2, accepted: 2 }));
    const r = await call(confirm, "POST", `/courier/deliveries/${a.order.id}/confirm`, { token: me.token, params: a.params, body: { items, received: 500, method: "CASH", qr: a.order.qrToken } });
    expect(r.status).toBe(422);
    expect((await db.order.findUniqueOrThrow({ where: { id: a.order.id } })).status).toBe("IN_TRANSIT");
  });

  it("проблема и «не доставлен»: причина обязательна, повтор с тем же ключом не дублирует", async () => {
    const me = await newCourier();
    const a = await assignedOrder(me.id, 2);
    const before = await stock();
    const url = `/courier/deliveries/${a.order.id}/problem`;
    await call(start, "POST", `/courier/deliveries/${a.order.id}/start`, { token: me.token, params: a.params });
    const bad = await call(problem, "POST", url, { token: me.token, params: a.params, body: { reason: "WHATEVER" } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields.reason).toBeTruthy();
    const noNote = await call(problem, "POST", url, { token: me.token, params: a.params, body: { reason: "OTHER" } });
    expect(noNote.body.error.fields.note).toBeTruthy();

    const key = `p-${tag}-${n++}`;
    const p1 = await call(problem, "POST", url, { token: me.token, params: a.params, key, body: { reason: "CLOSED", note: "Замок на двери" } });
    expect(p1.status).toBe(200);
    expect(p1.body.delivery).toMatchObject({ status: "DELIVERY_PROBLEM", problemReason: "CLOSED", can: { confirm: false, notDelivered: true } });
    const p2 = await call(problem, "POST", url, { token: me.token, params: a.params, key, body: { reason: "CLOSED", note: "Замок на двери" } });
    expect(p2.status).toBe(200);
    expect(p2.replay).toBe("true");
    expect(await db.orderEvent.count({ where: { orderId: a.order.id, type: "delivery.problem" } })).toBe(1);
    // Заказ с проблемой остаётся в списке на день
    expect((await call(deliveries, "GET", "/courier/deliveries", { token: me.token })).body.today[0].status).toBe("DELIVERY_PROBLEM");

    const nd = await call(problem, "POST", url, { token: me.token, params: a.params, body: { kind: "not_delivered", reason: "REFUSED" } });
    expect(nd.status).toBe(200);
    expect(nd.body.delivery).toMatchObject({ status: "NOT_DELIVERED", closed: true });
    // Товар вернулся в свободный остаток
    expect(await stock()).toEqual({ physical: before.physical, reserved: before.reserved - 2 });
    // Чужой доставщик сообщить о проблеме не может
    const other = await newCourier();
    expect((await call(problem, "POST", url, { token: other.token, params: a.params, body: { reason: "CLOSED" } })).status).toBe(404);
  });

  it("маршрут: свой порядок объезда и возврат к порядку по расстоянию", async () => {
    const me = await newCourier();
    const a = await assignedOrder(me.id);
    const b = await assignedOrder(me.id);
    const c = await assignedOrder(me.id);
    const ids = [c.order.id, a.order.id, b.order.id];
    const r = await call(putRoute, "PUT", "/courier/route", { token: me.token, body: { orderIds: ids } });
    expect(r.status).toBe(200);
    expect(r.body.manualOrder).toBe(true);
    expect(r.body.today.map((d: { id: string }) => d.id)).toEqual(ids);
    expect(r.body.routeUrl).toBeTruthy();
    // Заказ в пути всегда первый, и переставить его нельзя
    await call(start, "POST", `/courier/deliveries/${b.order.id}/start`, { token: me.token, params: b.params });
    const moved = await call(putRoute, "PUT", "/courier/route", { token: me.token, body: { orderIds: [b.order.id, a.order.id] } });
    expect(moved.status).toBe(422);
    const now = await call(deliveries, "GET", "/courier/deliveries", { token: me.token });
    expect(now.body.today.map((d: { id: string }) => d.id)).toEqual([b.order.id, c.order.id, a.order.id]);
    const reset = await call(resetRoute, "DELETE", "/courier/route", { token: me.token });
    expect(reset.body.manualOrder).toBe(false);
    expect(reset.body.today).toHaveLength(3);
  });

  it("история листается страницами", async () => {
    const me = await newCourier();
    for (let i = 0; i < 3; i++) {
      const a = await assignedOrder(me.id, 1);
      await call(start, "POST", `/courier/deliveries/${a.order.id}/start`, { token: me.token, params: a.params });
      const items = a.order.items.map((x) => ({ id: x.id, delivered: 1, accepted: 1 }));
      expect((await call(confirm, "POST", `/courier/deliveries/${a.order.id}/confirm`, { token: me.token, params: a.params, body: { items, received: 1000, method: "CARD", qr: a.order.qrToken } })).status).toBe(200);
    }
    const p1 = await call(history, "GET", "/courier/history?limit=2", { token: me.token });
    expect(p1.body.deliveries).toHaveLength(2);
    const p2 = await call(history, "GET", `/courier/history?limit=2&cursor=${p1.body.nextCursor}`, { token: me.token });
    expect(p2.body.deliveries).toHaveLength(1);
    expect(p2.body.nextCursor).toBeNull();
    // Оплата картой в кассу наличных не попадает
    expect((await call(cash, "GET", "/courier/cash", { token: me.token })).body).toMatchObject({ onHand: 0, orders: [] });
  });

  it("замена товара: задание видно доставщику и закрывается один раз", async () => {
    const me = await newCourier();
    const a = await assignedOrder(me.id, 4);
    await call(start, "POST", `/courier/deliveries/${a.order.id}/start`, { token: me.token, params: a.params });
    const items = a.order.items.map((i) => ({ id: i.id, delivered: 4, accepted: 4 }));
    await call(confirm, "POST", `/courier/deliveries/${a.order.id}/confirm`, { token: me.token, params: a.params, body: { items, received: 4000, method: "CASH", qr: a.order.qrToken } });
    const rep = await createReplacement(a.shop.id, { orderId: a.order.id, orderItemId: a.order.items[0].id, qty: 2, reason: "Брак", photoPaths: [], videoPaths: [] });
    await decideReplacement(supplierId, rep.id, true, null);
    await assignReplacement(supplierId, rep.id, { courierId: me.id });

    const list = await call(replacements, "GET", "/courier/replacements", { token: me.token });
    expect(list.body.replacements).toMatchObject([{ id: rep.id, status: "ASSIGNED", productName: "Сок API", qty: 2, reason: "Брак", orderNumber: a.order.number }]);
    expect((await call(deliveries, "GET", "/courier/deliveries", { token: me.token })).body.replacements).toHaveLength(1);

    const other = await newCourier();
    const url = `/courier/replacements/${rep.id}/complete`;
    expect((await call(completeReplacement, "POST", url, { token: other.token, params: { id: rep.id }, body: {} })).status).toBe(422);
    const key = `r-${tag}-${n++}`;
    const done = await call(completeReplacement, "POST", url, { token: me.token, params: { id: rep.id }, key, body: { comment: "Забрал 2 шт." } });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ ok: true, replacements: [] });
    const again = await call(completeReplacement, "POST", url, { token: me.token, params: { id: rep.id }, key, body: { comment: "Забрал 2 шт." } });
    expect(again.replay).toBe("true");
    expect(await db.returnedItem.count({ where: { replacementId: rep.id } })).toBe(1);
    expect((await call(completeReplacement, "POST", "/courier/replacements/nope/complete", { token: me.token, params: { id: "nope" }, body: {} })).status).toBe(404);
  });
});
