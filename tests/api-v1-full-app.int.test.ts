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
import { PUT as putLink } from "@/app/api/v1/supplier/units/[id]/link/route";
import { GET as home } from "@/app/api/v1/supplier/home/route";
import { POST as resubmit } from "@/app/api/v1/supplier/application/resubmit/route";
import { GET as getProfile, PUT as putProfile } from "@/app/api/v1/supplier/profile/route";
import { GET as delivery } from "@/app/api/v1/supplier/delivery/route";
import { GET as picking } from "@/app/api/v1/supplier/documents/picking/route";
import { GET as shipping } from "@/app/api/v1/supplier/documents/shipping/route";
import { GET as shopInvoice } from "@/app/api/v1/shop/orders/[id]/invoice/route";
import { PUT as putTeam } from "@/app/api/v1/supplier/team/[id]/route";
import { PUT as settings } from "@/app/api/v1/me/settings/route";
import { POST as tgLink, DELETE as tgUnlink } from "@/app/api/v1/me/telegram/route";
import { POST as deleteMe } from "@/app/api/v1/me/delete/route";
import { GET as getMe } from "@/app/api/v1/me/route";
import { GET as privacy } from "@/app/api/v1/legal/privacy/route";

// Мобильное API: всё приложение без сайта — главная и заявка поставщика, режим доставки, лист сборки,
// накладные на отгрузку, чек, «коробка = N штук», настройки аккаунта, удаление аккаунта, политика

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

describe.skipIf(!enabled)("API v1: всё приложение без сайта", () => {
  let boxId = "";
  let productId = "";
  beforeAll(async () => {
    territoryId = (await db.territory.create({ data: { name: `API район полн ${tag}`, type: "DISTRICT" } })).id;
    const mkSupplier = async (name: string, inn: string, who: string, status: "ACTIVE" | "NEEDS_INFO" = "ACTIVE") => {
      const s = await db.supplier.create({ data: { legalName: `ООО ${name}`, displayName: name, inn, legalAddress: "г. Ташкент", phone: "+998900000009", email: "f@t.uz", contactPerson: "-", officeAddress: "-", status, moderationComment: status === "ACTIVE" ? null : "Пришлите адрес склада", territories: { create: { territoryId } } } });
      const u = await newUser(who);
      await db.supplierMember.create({ data: { supplierId: s.id, userId: u.id, role: "OWNER" } });
      return { supplierId: s.id, ...u };
    };
    const a = await mkSupplier(`API полн ${tag}`, `6${tag}1`, "API хозяин полн");
    supplierId = a.supplierId;
    owner = a;
    rival = await mkSupplier(`API заявка ${tag}`, `6${tag}2`, "Новичок полн", "NEEDS_INFO");
    courier = await newUser("API доставщик полн");
    await db.supplierMember.create({ data: { supplierId, userId: courier.id, role: "COURIER" } });
    const p = await db.product.create({ data: { supplierId, name: "Вода API", units: { create: [{ kind: "PIECE", price: 3000 }, { kind: "BOX", price: 30000 }] } }, include: { units: true } });
    productId = p.id;
    unitId = p.units.find((u) => u.kind === "PIECE")!.id;
    boxId = p.units.find((u) => u.kind === "BOX")!.id;
    await db.$transaction((tx) => applyStock(tx, { unitId, type: "INITIAL", qty: 500 }, actor));
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("коробка = N штук: связать, повтор, убрать, ошибки", async () => {
    const params = { id: boxId };
    const link = await call(putLink, "PUT", `/supplier/units/${boxId}/link`, { token: owner.token, params, body: { baseUnitId: unitId, ratio: 12 } });
    expect(link.status).toBe(200);
    expect(link.body.changed).toBe(true);
    expect(link.body.product.id).toBe(productId);
    expect(link.body.product.units.find((u: { id: string }) => u.id === boxId)).toMatchObject({ baseUnitId: unitId, baseQty: 12 });
    expect((await call(putLink, "PUT", `/supplier/units/${boxId}/link`, { token: owner.token, params, body: { baseUnitId: unitId, ratio: 12 } })).body.changed).toBe(false);
    expect((await call(putLink, "PUT", `/supplier/units/${boxId}/link`, { token: owner.token, params, body: { baseUnitId: unitId } })).status).toBe(400);
    expect((await call(putLink, "PUT", `/supplier/units/${boxId}/link`, { token: owner.token, params, body: { baseUnitId: boxId, ratio: 2 } })).status).toBe(422);
    expect((await call(putLink, "PUT", `/supplier/units/${boxId}/link`, { token: rival.token, params, body: { baseUnitId: null } })).status).toBe(403);
    const off = await call(putLink, "PUT", `/supplier/units/${boxId}/link`, { token: owner.token, params, body: { baseUnitId: null } });
    expect(off.body.product.units.find((u: { id: string }) => u.id === boxId).baseUnitId).toBeNull();
  });

  it("главная: выручка, заказы, «сделать сейчас»; режим доставки", async () => {
    await deliveredOrder(2, 2, 6000);
    const shopUser = await newUser("API покупатель главная");
    const shop = await db.shop.create({ data: { name: `Киоск главная ${tag}`, phone: "+998901234567", address: "ул. 1", lat: 41.3, lng: 69.2, contactName: "Т", territoryId, members: { create: { userId: shopUser.id, role: "OWNER" } } } });
    await addToCart(shop, supplierId, unitId, 1);
    await checkout(shop, supplierId, place);

    const h = await call(home, "GET", "/supplier/home", { token: owner.token, lang: "uz" });
    expect(h.status).toBe(200);
    expect(h.body).toMatchObject({ supplier: { id: supplierId, status: "ACTIVE" }, application: null, revenue: { today: 6000, ordersToday: 1 }, orders: { byStatus: { PLACED: 1 } }, team: { couriers: 1 } });
    expect(h.body.todo[0]).toMatchObject({ key: "placed", count: 1, urgent: true });
    expect(h.body.todo[0].label).not.toMatch(/[А-Яа-я]/);
    expect((await call(home, "GET", "/supplier/home", { token: courier.token })).status).toBe(403);

    const d = await call(delivery, "GET", "/supplier/delivery", { token: owner.token });
    expect(d.body).toMatchObject({ selfDelivery: false, mine: null, deliverers: [{ userId: courier.id, role: "COURIER" }] });
    const me = await db.supplierMember.findFirstOrThrow({ where: { supplierId, userId: owner.id } });
    expect(d.body.memberId).toBe(me.id);
    await call(putTeam, "PUT", `/supplier/team/${me.id}`, { token: owner.token, params: { id: me.id }, body: { delivers: true } });
    const d2 = await call(delivery, "GET", "/supplier/delivery", { token: owner.token });
    expect(d2.body).toMatchObject({ selfDelivery: true, mine: { assigned: 0 } });
    expect(d2.body.deliverers).toHaveLength(2);
  });

  it("заявка на проверке: главная, профиль, повторная отправка", async () => {
    // Неактивному поставщику закрыто всё, кроме главной, заявки и профиля
    expect((await call(delivery, "GET", "/supplier/delivery", { token: rival.token })).status).toBe(403);
    const h = await call(home, "GET", "/supplier/home", { token: rival.token });
    expect(h.body).toMatchObject({ supplier: { status: "NEEDS_INFO" }, application: { moderationComment: "Пришлите адрес склада", canResubmit: true }, todo: [] });
    expect((await call(getProfile, "GET", "/supplier/profile", { token: rival.token })).status).toBe(200);
    expect((await call(putProfile, "PUT", "/supplier/profile", { token: rival.token, body: { legalAddress: "г. Ташкент, склад 5", officeTerritoryId: territoryId, officeLat: 41.3, officeLng: 69.2 } })).body.changed).toBe(true);
    const r = await call(resubmit, "POST", "/supplier/application/resubmit", { token: rival.token });
    expect(r.status).toBe(200);
    expect(r.body.application).toMatchObject({ status: "PENDING", canResubmit: false });
    expect(r.body.application.history[0]).toMatchObject({ from: "NEEDS_INFO", to: "PENDING" });
    expect((await call(resubmit, "POST", "/supplier/application/resubmit", { token: rival.token })).status).toBe(422);
    expect((await call(resubmit, "POST", "/supplier/application/resubmit", { token: owner.token })).status).toBe(422);
  });

  it("лист сборки и накладные на отгрузку", async () => {
    const shopUser = await newUser("API покупатель сборка");
    const shop = await db.shop.create({ data: { name: `Киоск сборка ${tag}`, phone: "+998901234567", address: "ул. 2", lat: 41.3, lng: 69.2, contactName: "Т", territoryId, members: { create: { userId: shopUser.id, role: "OWNER" } } } });
    await addToCart(shop, supplierId, unitId, 4);
    const r = await checkout(shop, supplierId, place);
    if (!r.placed) throw new Error("not placed");
    await supplierOrderAction(supplierId, r.orderId, "accept", null, "SUPPLIER_OWNER");

    const p = await call(picking, "GET", "/supplier/documents/picking", { token: owner.token });
    expect(p.status).toBe(200);
    expect(p.body.orders.map((o: { id: string }) => o.id)).toContain(r.orderId);
    expect(p.body.lines.find((l: { name: string }) => l.name === "Вода API")).toMatchObject({ total: 4, byShop: [{ shopName: shop.name, qty: 4 }] });
    const byIds = await call(picking, "GET", `/supplier/documents/picking?ids=${r.orderId}`, { token: owner.token });
    expect(byIds.body.orders).toHaveLength(1);
    expect((await call(picking, "GET", "/supplier/documents/picking?date=05.12.2026", { token: owner.token })).status).toBe(400);
    expect((await call(picking, "GET", `/supplier/documents/picking?ids=${r.orderId}`, { token: rival.token })).status).toBe(403);

    const s = await call(shipping, "GET", `/supplier/documents/shipping?ids=${r.orderId}`, { token: owner.token });
    expect(s.body.supplier.inn).toBe(`6${tag}1`);
    expect(s.body.invoices[0]).toMatchObject({ orderId: r.orderId, recipient: { name: shop.name }, total: 12000, paymentRequired: 12000, lines: [{ n: 1, name: "Вода API", qty: 4, sum: 12000 }] });
  });

  it("чек: поля в накладной", async () => {
    const o = await deliveredOrder(3, 3, 5000, true);
    const inv = await call(shopInvoice, "GET", `/shop/orders/${o.id}/invoice`, { token: o.shopToken, params: { id: o.id } });
    expect(inv.status).toBe(200);
    expect(inv.body.invoice ?? inv.body).toMatchObject({ shopBalance: 4000, payment: { paidToDebt: 0, overpaid: 0, receivedAmount: 5000 } });
    expect((inv.body.invoice ?? inv.body).qrUsedAt).toBeTruthy();
  });

  it("аккаунт: уведомления, Telegram, удаление; политика конфиденциальности", async () => {
    const u = await newUser("API аккаунт");
    const s = await call(settings, "PUT", "/me/settings", { token: u.token, body: { pushEnabled: false, telegramNotify: false } });
    expect(s.status).toBe(200);
    expect(s.body.user).toMatchObject({ pushEnabled: false, telegramNotify: false, telegramLinked: false });
    expect((await call(settings, "PUT", "/me/settings", { token: u.token, body: { pushEnabled: "yes" } })).status).toBe(400);
    // Бот в тестах не настроен
    expect([200, 503]).toContain((await call(tgLink, "POST", "/me/telegram", { token: u.token })).status);
    await db.user.update({ where: { id: u.id }, data: { telegramChatId: "12345" } });
    expect((await call(getMe, "GET", "/me", { token: u.token })).body.user.telegramLinked).toBe(true);
    expect((await call(tgUnlink, "DELETE", "/me/telegram", { token: u.token })).body.user.telegramLinked).toBe(false);

    expect((await call(deleteMe, "POST", "/me/delete", { token: u.token, body: { password: "x-password-1" } })).status).toBe(400);
    const wrong = await call(deleteMe, "POST", "/me/delete", { token: u.token, body: { password: "nope", confirm: true } });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.fields.password).toBeTruthy();
    const del = await call(deleteMe, "POST", "/me/delete", { token: u.token, body: { password: "x-password-1", confirm: true } });
    expect(del.body).toEqual({ deleted: true });
    expect((await call(getMe, "GET", "/me", { token: u.token })).status).toBe(401);

    const ru = await call(privacy, "GET", "/legal/privacy");
    expect(ru.status).toBe(200);
    expect(ru.body).toMatchObject({ locale: "ru", title: "Политика конфиденциальности", url: "/privacy" });
    expect(ru.body.blocks[0].type).toBe("paragraph");
    expect(ru.body.blocks.some((b: { type: string }) => b.type === "list")).toBe(true);
    expect(JSON.stringify(ru.body.blocks)).not.toMatch(/\{contact\}|\[\[/);
    const uz = await call(privacy, "GET", "/legal/privacy?lang=uz");
    expect(uz.body.title).toBe("Maxfiylik siyosati");
  });
});
