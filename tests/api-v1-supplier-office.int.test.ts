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
import { GET as listShops } from "@/app/api/v1/supplier/shops/route";
import { GET as getShop } from "@/app/api/v1/supplier/shops/[id]/route";
import { PUT as putCredit } from "@/app/api/v1/supplier/shops/[id]/credit/route";
import { POST as addPayment } from "@/app/api/v1/supplier/shops/[id]/payments/route";
import { POST as addCorrection } from "@/app/api/v1/supplier/shops/[id]/corrections/route";
import { GET as getCash } from "@/app/api/v1/supplier/cash/route";
import { POST as handover } from "@/app/api/v1/supplier/cash/handovers/route";
import { GET as listPromos, POST as createPromo } from "@/app/api/v1/supplier/promotions/route";
import { PUT as putPromo } from "@/app/api/v1/supplier/promotions/[id]/route";
import { GET as listTeam, POST as addMember } from "@/app/api/v1/supplier/team/route";
import { PUT as putMember } from "@/app/api/v1/supplier/team/[id]/route";
import { POST as resetPassword } from "@/app/api/v1/supplier/team/[id]/reset-password/route";
import { GET as report } from "@/app/api/v1/supplier/reports/route";
import { GET as supplierInvoice } from "@/app/api/v1/supplier/orders/[id]/invoice/route";
import { GET as shopInvoice } from "@/app/api/v1/shop/orders/[id]/invoice/route";
import { POST as login } from "@/app/api/v1/auth/login/route";

// Мобильное API, шаг 4 (часть 3): поставщик — долги магазинов, касса, акции, команда, отчёты, накладные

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
let giftUnitId = "";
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

describe.skipIf(!enabled)("API v1: поставщик, долги, касса, акции, команда, отчёты, накладные", () => {
  beforeAll(async () => {
    territoryId = (await db.territory.create({ data: { name: `API район офиса ${tag}`, type: "DISTRICT" } })).id;
    const mkSupplier = async (name: string, inn: string, who: string) => {
      const s = await db.supplier.create({ data: { legalName: `ООО ${name}`, displayName: name, inn, legalAddress: "г. Ташкент", phone: "+998900000009", email: "f@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE", territories: { create: { territoryId } } } });
      const u = await newUser(who);
      await db.supplierMember.create({ data: { supplierId: s.id, userId: u.id, role: "OWNER" } });
      return { supplierId: s.id, ...u };
    };
    const a = await mkSupplier(`API офис ${tag}`, `3${tag}1`, "API хозяин");
    supplierId = a.supplierId;
    owner = a;
    rival = await mkSupplier(`API соперник ${tag}`, `3${tag}2`, "Соперник");
    courier = await newUser("API кассир-доставщик");
    await db.supplierMember.create({ data: { supplierId, userId: courier.id, role: "COURIER" } });
    const mk = async (name: string, price: number) => {
      const p = await db.product.create({ data: { supplierId, name, units: { create: { kind: "PIECE", price } } }, include: { units: true } });
      await db.$transaction((tx) => applyStock(tx, { unitId: p.units[0].id, type: "INITIAL", qty: 500 }, actor));
      return p.units[0].id;
    };
    unitId = await mk("Кофе API", 10000);
    giftUnitId = await mk("Ложка API", 500);
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("магазины и долги: список, карточка, кредит, погашение, корректировка", async () => {
    const paid = await deliveredOrder(2, 2, 20000);
    const debtor = await deliveredOrder(5, 5, 10000, true);
    const list = await call(listShops, "GET", "/supplier/shops", { token: owner.token });
    expect(list.status).toBe(200);
    // Должник — первым
    expect(list.body.shops[0]).toMatchObject({ id: debtor.shop.id, balance: 40000, tone: "due", creditAllowed: true, completedOrders: 1 });
    expect(list.body.shops.find((s: { id: string }) => s.id === paid.shop.id)).toMatchObject({ balance: 0, tone: "none" });
    expect((await call(listShops, "GET", "/supplier/shops?filter=debt", { token: owner.token })).body.shops.map((s: { id: string }) => s.id)).toEqual([debtor.shop.id]);
    expect((await call(listShops, "GET", "/supplier/shops", { token: rival.token })).body.shops).toHaveLength(0);

    const id = debtor.shop.id;
    const params = { id };
    expect((await call(getShop, "GET", `/supplier/shops/${id}`, { token: rival.token, params })).status).toBe(404);
    const card = await call(getShop, "GET", `/supplier/shops/${id}`, { token: owner.token, params, lang: "uz" });
    expect(card.body.shop.account).toMatchObject({ balance: 40000, creditAllowed: true, creditLimit: null });
    expect(card.body.shop.entries.map((e: { type: string }) => e.type)).toEqual(expect.arrayContaining(["ORDER_CHARGE", "ORDER_PAYMENT"]));
    expect(card.body.shop.orders).toMatchObject([{ id: debtor.id, status: "COMPLETED", orderDebt: 40000 }]);
    expect(card.body.shop.orders[0].statusText).not.toMatch(/[А-Яа-я]/);

    const credit = await call(putCredit, "PUT", `/supplier/shops/${id}/credit`, { token: owner.token, params, body: { creditAllowed: true, creditLimit: 100000, paymentTermDays: 14 } });
    expect(credit.body.shop.account).toMatchObject({ creditLimit: 100000, paymentTermDays: 14 });
    expect(credit.body.shop.account.dueDate).toBeTruthy();
    expect((await call(putCredit, "PUT", `/supplier/shops/${id}/credit`, { token: owner.token, params, body: { creditAllowed: true, paymentTermDays: 0 } })).status).toBe(400);
    expect((await call(putCredit, "PUT", `/supplier/shops/${id}/credit`, { token: rival.token, params, body: { creditAllowed: true } })).status).toBe(404);

    // Погашение: без ключа нельзя, повтор с ключом не удваивает
    const purl = `/supplier/shops/${id}/payments`;
    expect((await call(addPayment, "POST", purl, { token: owner.token, params, body: { amount: 15000 } })).status).toBe(400);
    const k = key();
    const pay = await call(addPayment, "POST", purl, { token: owner.token, params, key: k, body: { amount: 15000, method: "TRANSFER", comment: "по счёту" } });
    expect(pay.status).toBe(201);
    expect(pay.body.shop.account.balance).toBe(25000);
    expect((await call(addPayment, "POST", purl, { token: owner.token, params, key: k, body: { amount: 15000, method: "TRANSFER", comment: "по счёту" } })).replay).toBe("true");
    expect(Number((await db.shopAccount.findFirstOrThrow({ where: { shopId: id, supplierId } })).balance)).toBe(25000);
    expect((await call(addPayment, "POST", purl, { token: owner.token, params, key: key(), body: { amount: 1, date: "2999-01-01" } })).status).toBe(400);
    expect((await call(addPayment, "POST", purl, { token: rival.token, params, key: key(), body: { amount: 1 } })).status).toBe(404);

    const curl = `/supplier/shops/${id}/corrections`;
    expect((await call(addCorrection, "POST", curl, { token: owner.token, params, key: key(), body: { amount: 0, reason: "x" } })).status).toBe(400);
    const cor = await call(addCorrection, "POST", curl, { token: owner.token, params, key: key(), body: { amount: -5000, reason: "Скидка за брак", orderId: debtor.id } });
    expect(cor.status).toBe(201);
    expect(cor.body.shop.account.balance).toBe(20000);
    expect(cor.body.shop.entries[0]).toMatchObject({ type: "CORRECTION", amount: -5000, orderNumber: debtor.number, userName: "API хозяин" });
    expect((await call(addCorrection, "POST", curl, { token: rival.token, params, key: key(), body: { amount: 1000, reason: "чужой" } })).status).toBe(404);
  });

  it("касса доставщиков: сколько на руках, приём наличных с расхождением", async () => {
    const before = (await call(getCash, "GET", "/supplier/cash", { token: owner.token })).body;
    const row = before.couriers.find((c: { courierId: string }) => c.courierId === courier.id);
    expect(row.onHand).toBeGreaterThan(0);
    expect(before.totalOnHand).toBe(row.onHand);
    expect((await call(handover, "POST", "/supplier/cash/handovers", { token: owner.token, body: { courierId: courier.id, amount: 1000 } })).status).toBe(400);
    const k = key();
    const body = { courierId: courier.id, amount: row.onHand - 3000, comment: "Не хватает" };
    const h = await call(handover, "POST", "/supplier/cash/handovers", { token: owner.token, key: k, body });
    expect(h.status).toBe(201);
    expect(h.body).toMatchObject({ onHandBefore: row.onHand, diff: 3000, totalOnHand: 3000 });
    expect(h.body.couriers[0].handovers[0]).toMatchObject({ amount: row.onHand - 3000, diff: 3000, comment: "Не хватает" });
    expect((await call(handover, "POST", "/supplier/cash/handovers", { token: owner.token, key: k, body })).replay).toBe("true");
    expect(await db.cashHandover.count({ where: { supplierId, courierId: courier.id } })).toBe(1);
    // Чужой поставщик принять кассу у этого доставщика не может
    const foreign = await call(handover, "POST", "/supplier/cash/handovers", { token: rival.token, key: key(), body: { courierId: courier.id, amount: 100 } });
    expect(foreign.status).toBe(422);
  });

  it("акции: создать, остановить, включить", async () => {
    const body = { name: `10+1 ${tag}`, triggerUnitId: unitId, triggerQty: 10, giftUnitId, giftQty: 1, startsAt: "2026-01-01", endsAt: "2099-12-31" };
    expect((await call(createPromo, "POST", "/supplier/promotions", { token: owner.token, body })).status).toBe(400);
    expect((await call(createPromo, "POST", "/supplier/promotions", { token: owner.token, key: key(), body: { ...body, endsAt: "2025-01-01" } })).body.error.fields.endsAt).toBeTruthy();
    expect((await call(createPromo, "POST", "/supplier/promotions", { token: owner.token, key: key(), body: { ...body, triggerQty: 1.5 } })).body.error.fields.triggerQty).toBeTruthy();
    expect((await call(createPromo, "POST", "/supplier/promotions", { token: rival.token, key: key(), body })).status).toBe(404);
    const k = key();
    const r = await call(createPromo, "POST", "/supplier/promotions", { token: owner.token, key: k, body });
    expect(r.status).toBe(201);
    expect(r.body.promotions).toMatchObject([{ id: r.body.id, name: body.name, triggerName: "Кофе API", triggerQty: 10, giftName: "Ложка API", giftQty: 1, repeatable: true, isActive: true, running: true }]);
    await call(createPromo, "POST", "/supplier/promotions", { token: owner.token, key: k, body });
    expect(await db.bonusPromotion.count({ where: { supplierId } })).toBe(1);
    const id = r.body.id;
    const off = await call(putPromo, "PUT", `/supplier/promotions/${id}`, { token: owner.token, params: { id }, body: { isActive: false } });
    expect(off.body.promotions[0]).toMatchObject({ isActive: false, running: false });
    await call(putPromo, "PUT", `/supplier/promotions/${id}`, { token: owner.token, params: { id }, body: { isActive: false } });
    expect(await db.auditLog.count({ where: { entity: "BonusPromotion", entityId: id, action: "deactivate" } })).toBe(1);
    expect((await call(putPromo, "PUT", `/supplier/promotions/${id}`, { token: rival.token, params: { id }, body: { isActive: true } })).status).toBe(404);
    expect((await call(listPromos, "GET", "/supplier/promotions", { token: owner.token })).body.promotions).toHaveLength(1);
  });

  it("команда: добавить с временным паролем, сбросить пароль, отключить, «развожу сам»", async () => {
    const phone = `+99897${tag}`;
    const bad = await call(addMember, "POST", "/supplier/team", { token: owner.token, body: { fullName: "Новый", phone: "123", role: "COURIER" } });
    expect(bad.body.error.fields.phone).toBeTruthy();
    const add = await call(addMember, "POST", "/supplier/team", { token: owner.token, body: { fullName: "Новый доставщик", phone, role: "COURIER" } });
    expect(add.status).toBe(201);
    expect(add.body.tempPassword).toBeTruthy();
    const row = add.body.team.find((m: { id: string }) => m.id === add.body.memberId);
    expect(row).toMatchObject({ name: "Новый доставщик", phone, role: "COURIER", isActive: true, me: false, can: { manage: true } });
    expect(add.body.team.find((m: { me: boolean }) => m.me)).toMatchObject({ role: "OWNER", can: { manage: false, setDelivers: true } });
    const dup = await call(addMember, "POST", "/supplier/team", { token: owner.token, body: { fullName: "Новый доставщик", phone, role: "COURIER" } });
    expect(dup.status).toBe(400);
    // Временный пароль рабочий и требует смены
    const signIn = (password: string) => call(login, "POST", "/auth/login", { body: { phone, password } });
    const first = await signIn(add.body.tempPassword);
    expect(first.status).toBe(200);
    expect(first.body.me.user.mustChangePassword).toBe(true);

    const id = add.body.memberId;
    const reset = await call(resetPassword, "POST", `/supplier/team/${id}/reset-password`, { token: owner.token, params: { id } });
    expect(reset.status).toBe(200);
    expect(reset.body.tempPassword).not.toBe(add.body.tempPassword);
    expect((await signIn(add.body.tempPassword)).status).toBe(401);
    expect((await signIn(reset.body.tempPassword)).status).toBe(200);
    // Пароли в таблицу повторов не попадают
    expect(await db.apiIdempotency.count({ where: { userId: owner.id, response: { string_contains: reset.body.tempPassword } } })).toBe(0);

    expect((await call(putMember, "PUT", `/supplier/team/${id}`, { token: rival.token, params: { id }, body: { isActive: false } })).status).toBe(404);
    const off = await call(putMember, "PUT", `/supplier/team/${id}`, { token: owner.token, params: { id }, body: { isActive: false } });
    expect(off.body.team.find((m: { id: string }) => m.id === id).isActive).toBe(false);
    expect((await call(putMember, "PUT", `/supplier/team/${id}`, { token: owner.token, params: { id }, body: { isActive: false } })).status).toBe(200);
    expect(await db.auditLog.count({ where: { entity: "SupplierMember", entityId: id, action: "deactivate" } })).toBe(1);

    // Владелец отмечает, что развозит сам; себя отключить нельзя
    const me = add.body.team.find((m: { me: boolean }) => m.me).id;
    const self = await call(putMember, "PUT", `/supplier/team/${me}`, { token: owner.token, params: { id: me }, body: { delivers: true } });
    expect(self.body.team.find((m: { me: boolean }) => m.me).delivers).toBe(true);
    expect((await call(putMember, "PUT", `/supplier/team/${me}`, { token: owner.token, params: { id: me }, body: { isActive: false } })).status).toBe(422);
    expect((await call(listTeam, "GET", "/supplier/team", { token: owner.token })).body.team.length).toBeGreaterThanOrEqual(3);
  });

  it("отчёт за период", async () => {
    const r = await call(report, "GET", "/supplier/reports?period=month", { token: owner.token });
    expect(r.status).toBe(200);
    expect(r.body.period).toBe("month");
    expect(r.body.sales.orders).toBeGreaterThanOrEqual(2);
    expect(r.body.sales.turnover).toBe(65000); // 20000 + 50000 минус корректировка 5000 по заказу
    expect(r.body.sales.byProduct[0]).toMatchObject({ amount: 70000 });
    expect(r.body.finance.currentDebt).toBe(20000);
    expect(r.body.logistics.couriers.length).toBeGreaterThan(0);
    const empty = await call(report, "GET", "/supplier/reports?period=custom&from=2020-01-01&to=2020-01-31", { token: owner.token });
    expect(empty.body.sales).toMatchObject({ turnover: 0, orders: 0 });
    expect((await call(report, "GET", "/supplier/reports?period=custom&from=2020-01-01&to=2026-01-01", { token: owner.token })).status).toBe(400);
    expect((await call(report, "GET", "/supplier/reports", { token: rival.token })).body.sales.orders).toBe(0);
  });

  it("накладная по полученному заказу: одинакова для поставщика и магазина", async () => {
    const o = await deliveredOrder(4, 3, 30000);
    const params = { id: o.id };
    const s = await call(supplierInvoice, "GET", `/supplier/orders/${o.id}/invoice`, { token: owner.token, params, lang: "uz" });
    expect(s.status).toBe(200);
    expect(s.body.invoice).toMatchObject({
      number: o.number,
      status: "PARTIALLY_ACCEPTED",
      total: 30000,
      supplier: { name: `ООО API офис ${tag}`, inn: `3${tag}1` },
      recipient: { name: o.shop.name, address: "ул. Тестовая, 1", contactName: "Приёмщик" },
      payment: { receivedAmount: 30000, receivedMethod: "CASH", orderDebt: 0 },
      handedBy: "API кассир-доставщик",
    });
    expect(s.body.invoice.lines).toMatchObject([{ n: 1, name: "Кофе API", ordered: 4, delivered: 4, accepted: 3, notAccepted: 1, price: 10000, sum: 30000 }]);
    expect(s.body.invoice.lines[0].unitLabel).not.toMatch(/[А-Яа-я]/);
    const m = await call(shopInvoice, "GET", `/shop/orders/${o.id}/invoice`, { token: o.shopToken, params });
    expect(m.body.invoice.lines).toEqual((await call(supplierInvoice, "GET", `/supplier/orders/${o.id}/invoice`, { token: owner.token, params })).body.invoice.lines);
    // Чужие накладную не видят
    expect((await call(supplierInvoice, "GET", `/supplier/orders/${o.id}/invoice`, { token: rival.token, params })).status).toBe(404);
    const other = await deliveredOrder(1, 1, 10000);
    expect((await call(shopInvoice, "GET", `/shop/orders/${o.id}/invoice`, { token: other.shopToken, params })).status).toBe(404);
  });
});
