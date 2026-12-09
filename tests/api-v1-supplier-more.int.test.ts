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
import { completeReplacement, createReplacement } from "@/lib/replacements";
import { GET as listReplacements } from "@/app/api/v1/supplier/replacements/route";
import { GET as getReplacement } from "@/app/api/v1/supplier/replacements/[id]/route";
import { POST as decide } from "@/app/api/v1/supplier/replacements/[id]/decision/route";
import { POST as creditRep } from "@/app/api/v1/supplier/replacements/[id]/credit/route";
import { POST as assignRep } from "@/app/api/v1/supplier/replacements/[id]/assign/route";
import { GET as listReturned } from "@/app/api/v1/supplier/returned/route";
import { PUT as putReturned } from "@/app/api/v1/supplier/returned/[id]/route";
import { GET as commission } from "@/app/api/v1/supplier/commission/route";
import { GET as getProfile, PUT as putProfile } from "@/app/api/v1/supplier/profile/route";
import { GET as getTerritory, PUT as putTerritory } from "@/app/api/v1/supplier/territory/route";
import { PUT as putTerms } from "@/app/api/v1/supplier/territory/terms/route";
import { GET as getMap } from "@/app/api/v1/supplier/map/route";
import { GET as getAudit } from "@/app/api/v1/supplier/audit/route";

// Мобильное API: разделы поставщика «Ещё» — замены, возвращённые, комиссия, профиль, территория, карта, журнал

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

describe.skipIf(!enabled)("API v1: поставщик — замены, возвращённые, комиссия, профиль, территория, карта, журнал", () => {
  beforeAll(async () => {
    territoryId = (await db.territory.create({ data: { name: `API район Ещё ${tag}`, type: "DISTRICT" } })).id;
    const mkSupplier = async (name: string, inn: string, who: string) => {
      const s = await db.supplier.create({ data: { legalName: `ООО ${name}`, displayName: name, inn, legalAddress: "г. Ташкент", phone: "+998900000009", email: "f@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE", territories: { create: { territoryId } } } });
      const u = await newUser(who);
      await db.supplierMember.create({ data: { supplierId: s.id, userId: u.id, role: "OWNER" } });
      return { supplierId: s.id, ...u };
    };
    const a = await mkSupplier(`API ещё ${tag}`, `4${tag}1`, "API хозяин ещё");
    supplierId = a.supplierId;
    owner = a;
    rival = await mkSupplier(`API соперник ещё ${tag}`, `4${tag}2`, "Соперник ещё");
    courier = await newUser("API доставщик ещё");
    await db.supplierMember.create({ data: { supplierId, userId: courier.id, role: "COURIER" } });
    const p = await db.product.create({ data: { supplierId, name: "Чай API", units: { create: { kind: "PIECE", price: 10000 } } }, include: { units: true } });
    await db.$transaction((tx) => applyStock(tx, { unitId: p.units[0].id, type: "INITIAL", qty: 500 }, actor));
    unitId = p.units[0].id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  const stock = async () => db.productUnit.findUniqueOrThrow({ where: { id: unitId } });
  const newRep = async (o: Awaited<ReturnType<typeof deliveredOrder>>, qty = 1) => {
    const order = await db.order.findUniqueOrThrow({ where: { id: o.id }, include: { items: true } });
    return createReplacement(o.shop.id, { orderId: o.id, orderItemId: order.items[0].id, qty, reason: "Брак", photoPaths: [], videoPaths: [] });
  };

  it("замены: список, карточка, отказ, согласование, назначение, зачёт; чужой не видит", async () => {
    const o = await deliveredOrder(5, 5, 50000);
    const r1 = await newRep(o, 1);
    const r2 = await newRep(o, 1);
    const r3 = await newRep(o, 1);

    const list = await call(listReplacements, "GET", "/supplier/replacements?status=NEW", { token: owner.token });
    expect(list.status).toBe(200);
    expect(list.body.replacements.map((r: { id: string }) => r.id)).toEqual(expect.arrayContaining([r1.id, r2.id, r3.id]));
    expect(list.body.counts.NEW).toBeGreaterThanOrEqual(3);
    expect(list.body.replacements[0]).toMatchObject({ status: "NEW", canDecide: true, canCredit: true, canAssign: false, shopName: o.shop.name, orderNumber: o.number });
    expect((await call(listReplacements, "GET", "/supplier/replacements", { token: rival.token })).body.replacements).toHaveLength(0);
    expect((await call(listReplacements, "GET", "/supplier/replacements", { token: courier.token })).status).toBe(403);

    const params = { id: r1.id };
    expect((await call(getReplacement, "GET", `/supplier/replacements/${r1.id}`, { token: rival.token, params })).status).toBe(404);
    const card = await call(getReplacement, "GET", `/supplier/replacements/${r1.id}`, { token: owner.token, params });
    expect(card.body.replacement).toMatchObject({ creditAmount: 10000, couriers: [{ id: courier.id }] });

    // Отказ без причины — ошибка поля
    const noReason = await call(decide, "POST", `/supplier/replacements/${r1.id}/decision`, { token: owner.token, params, body: { approve: false } });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.fields.comment).toBeTruthy();
    expect((await call(decide, "POST", `/supplier/replacements/${r1.id}/decision`, { token: rival.token, params, body: { approve: true } })).status).toBe(404);
    const rej = await call(decide, "POST", `/supplier/replacements/${r1.id}/decision`, { token: owner.token, params, body: { approve: false, comment: "Не брак" } });
    expect(rej.body.replacement).toMatchObject({ status: "REJECTED", decisionComment: "Не брак" });
    expect((await call(decide, "POST", `/supplier/replacements/${r1.id}/decision`, { token: owner.token, params, body: { approve: true } })).status).toBe(422);

    // Согласование резервирует товар; повтор с тем же ключом не резервирует второй раз
    const before = Number((await stock()).reservedQty);
    const k = key();
    const ok = await call(decide, "POST", `/supplier/replacements/${r2.id}/decision`, { token: owner.token, params: { id: r2.id }, key: k, body: { approve: true } });
    expect(ok.body.replacement).toMatchObject({ status: "APPROVED", canAssign: true });
    const again = await call(decide, "POST", `/supplier/replacements/${r2.id}/decision`, { token: owner.token, params: { id: r2.id }, key: k, body: { approve: true } });
    expect(again.replay).toBe("true");
    expect(Number((await stock()).reservedQty)).toBe(before + 1);

    // Назначение: ровно одно из двух
    expect((await call(assignRep, "POST", `/supplier/replacements/${r2.id}/assign`, { token: owner.token, params: { id: r2.id }, body: {} })).status).toBe(400);
    expect((await call(assignRep, "POST", `/supplier/replacements/${r2.id}/assign`, { token: owner.token, params: { id: r2.id }, body: { courierId: rival.id } })).status).toBe(422);
    const asg = await call(assignRep, "POST", `/supplier/replacements/${r2.id}/assign`, { token: owner.token, params: { id: r2.id }, body: { courierId: courier.id } });
    expect(asg.body.replacement).toMatchObject({ status: "ASSIGNED", courier: { id: courier.id } });

    // Зачёт в баланс: без ключа нельзя, с ключом — долг уменьшается один раз
    expect((await call(creditRep, "POST", `/supplier/replacements/${r3.id}/credit`, { token: owner.token, params: { id: r3.id }, body: {} })).status).toBe(400);
    const ck = key();
    const cr = await call(creditRep, "POST", `/supplier/replacements/${r3.id}/credit`, { token: owner.token, params: { id: r3.id }, key: ck, body: { comment: "Скидка" } });
    expect(cr.status).toBe(200);
    expect(cr.body).toMatchObject({ creditedAmount: 10000, replacement: { status: "CREDITED" } });
    expect((await call(creditRep, "POST", `/supplier/replacements/${r3.id}/credit`, { token: owner.token, params: { id: r3.id }, key: ck, body: { comment: "Скидка" } })).replay).toBe("true");
    const acc = await db.shopAccount.findUniqueOrThrow({ where: { shopId_supplierId: { shopId: o.shop.id, supplierId } } });
    expect(Number(acc.balance)).toBe(-10000);
  });

  it("возвращённые: список, статус, возврат в остаток один раз", async () => {
    const o = await deliveredOrder(3, 3, 30000);
    const r = await newRep(o, 2);
    await call(decide, "POST", `/supplier/replacements/${r.id}/decision`, { token: owner.token, params: { id: r.id }, body: { approve: true } });
    await call(assignRep, "POST", `/supplier/replacements/${r.id}/assign`, { token: owner.token, params: { id: r.id }, body: { courierId: courier.id } });
    await completeReplacement(courier.id, r.id, null, []);

    const list = await call(listReturned, "GET", "/supplier/returned", { token: owner.token, lang: "uz" });
    expect(list.status).toBe(200);
    const item = list.body.items.find((i: { replacement: { id: string } | null }) => i.replacement?.id === r.id);
    expect(item).toMatchObject({ status: "PENDING_CHECK", qty: 2, isFinal: false, shopName: o.shop.name, courierName: "API доставщик ещё" });
    expect(list.body.statuses.find((s: { value: string }) => s.value === "BACK_TO_STOCK")).toMatchObject({ final: true });
    expect(item.statusText).not.toMatch(/[А-Яа-я]/);
    expect((await call(listReturned, "GET", "/supplier/returned", { token: rival.token })).body.items).toHaveLength(0);

    const params = { id: item.id };
    expect((await call(putReturned, "PUT", `/supplier/returned/${item.id}`, { token: rival.token, params, body: { status: "CHECKED" } })).status).toBe(404);
    expect((await call(putReturned, "PUT", `/supplier/returned/${item.id}`, { token: owner.token, params, body: { status: "LOST" } })).status).toBe(400);
    expect((await call(putReturned, "PUT", `/supplier/returned/${item.id}`, { token: owner.token, params, body: { status: "USABLE" } })).body.item.status).toBe("USABLE");
    const physical = Number((await stock()).physicalQty);
    const back = await call(putReturned, "PUT", `/supplier/returned/${item.id}`, { token: owner.token, params, body: { status: "BACK_TO_STOCK", comment: "Целый" } });
    expect(back.body.item).toMatchObject({ status: "BACK_TO_STOCK", isFinal: true });
    expect(Number((await stock()).physicalQty)).toBe(physical + 2);
    // Окончательный статус не меняется, повтор не добавляет товар
    expect((await call(putReturned, "PUT", `/supplier/returned/${item.id}`, { token: owner.token, params, body: { status: "BACK_TO_STOCK" } })).status).toBe(422);
    expect(Number((await stock()).physicalQty)).toBe(physical + 2);
  });

  it("комиссия: ставка, начисление за месяц, счета", async () => {
    await db.supplier.update({ where: { id: supplierId }, data: { commissionRate: 2 } });
    await db.commissionInvoice.create({ data: { supplierId, period: new Date(Date.UTC(2026, 0, 1)), orders: 3, turnover: 100000, amount: 2000, dueDate: new Date(Date.UTC(2026, 1, 10)) } });
    const r = await call(commission, "GET", "/supplier/commission", { token: owner.token });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ rate: 2, individualRate: true, toPay: 2000, overdue: 2000 });
    expect(r.body.invoices[0]).toMatchObject({ period: "2026-01-01", amount: 2000, status: "ISSUED", isOverdue: true });
    expect(r.body.currentMonth.orders).toBeGreaterThan(0);
    expect((await call(commission, "GET", "/supplier/commission", { token: rival.token })).body.invoices).toHaveLength(0);
  });

  it("профиль: чтение, частичное изменение, условия заказа, ошибки полей, журнал", async () => {
    const g = await call(getProfile, "GET", "/supplier/profile", { token: owner.token });
    expect(g.body.profile).toMatchObject({ id: supplierId, inn: `4${tag}1`, terms: { minOrderLimits: [], skipAssembly: false }, delivery: { selfDelivery: false, deliverers: 1 } });
    const put = await call(putProfile, "PUT", "/supplier/profile", {
      token: owner.token,
      body: { displayName: "Новое имя", extraPhones: ["90 111 22 33"], officeTerritoryId: territoryId, officeAddress: "ул. Новая, 5", officeLat: 41.3, officeLng: 69.25, minOrderTotal: 150000, orderCutoffHour: 16, skipAssembly: true },
    });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ changed: true, profile: { displayName: "Новое имя", extraPhones: ["+998901112233"], officeLat: 41.3, terms: { orderCutoffHour: 16, skipAssembly: true, creditOverLimitBlock: false } } });
    // Старое поле minOrderTotal принимается от старых версий приложения, но ничего не меняет: минимум теперь по районам
    expect(put.body.profile.terms.minOrderTotal).toBeUndefined();
    expect(put.body.profile.terms.minOrderLimits).toEqual([]);
    // Остальные поля не тронуты
    expect(put.body.profile.legalName).toBe(g.body.profile.legalName);
    expect((await call(putProfile, "PUT", "/supplier/profile", { token: owner.token, body: { displayName: "Новое имя" } })).body.changed).toBe(false);
    const bad = await call(putProfile, "PUT", "/supplier/profile", { token: owner.token, body: { phone: "123", orderCutoffHour: 30, email: "x" } });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(["email", "orderCutoffHour", "phone"]);
    expect((await call(putProfile, "PUT", "/supplier/profile", { token: owner.token, body: { officeTerritoryId: "nope" } })).status).toBe(422);
    expect((await call(getProfile, "GET", "/supplier/profile", { token: courier.token })).status).toBe(403);

    const log = await call(getAudit, "GET", "/supplier/audit?entity=Supplier", { token: owner.token });
    expect(log.body.entries.map((e: { action: string }) => e.action)).toEqual(expect.arrayContaining(["profile.update", "terms.update"]));
    expect(log.body.entries[0]).toMatchObject({ actorName: "API хозяин ещё", entity: "Supplier" });
    // Условия обратно, чтобы следующие заказы оформлялись
    const reset = await call(putProfile, "PUT", "/supplier/profile", { token: owner.token, body: { orderCutoffHour: null, skipAssembly: false } });
    expect(reset.body.profile.terms).toMatchObject({ orderCutoffHour: null, skipAssembly: false });
  });

  it("территория: список, дни и доставщик, замена списка", async () => {
    const parent = await db.territory.create({ data: { name: `API город ${tag}`, type: "CITY" } });
    const child = await db.territory.create({ data: { name: `API район 2 ${tag}`, type: "DISTRICT", parentId: parent.id } });
    const g = await call(getTerritory, "GET", "/supplier/territory", { token: owner.token });
    expect(g.body.territories).toMatchObject([{ territoryId, weekdays: [], courierId: null }]);
    expect(g.body.couriers).toEqual([{ id: courier.id, name: "API доставщик ещё" }]);
    expect(g.body.shopsCovered).toBeGreaterThan(0);

    const terms = await call(putTerms, "PUT", "/supplier/territory/terms", { token: owner.token, body: { territories: [{ territoryId, weekdays: [3, 1, 1], courierId: courier.id }] } });
    expect(terms.body).toMatchObject({ changed: true, territories: [{ territoryId, weekdays: [1, 3], courierId: courier.id, courierName: "API доставщик ещё" }] });
    expect((await call(putTerms, "PUT", "/supplier/territory/terms", { token: owner.token, body: { territories: [{ territoryId: child.id, weekdays: [], courierId: null }] } })).status).toBe(422);

    const put = await call(putTerritory, "PUT", "/supplier/territory", { token: owner.token, body: { territoryIds: [territoryId, child.id] } });
    expect(put.body.changed).toBe(true);
    expect(put.body.territories).toHaveLength(2);
    // Оставшаяся территория сохранила дни и доставщика
    expect(put.body.territories.find((t: { territoryId: string }) => t.territoryId === territoryId)).toMatchObject({ weekdays: [1, 3], courierId: courier.id });
    expect(put.body.territories.find((t: { territoryId: string }) => t.territoryId === child.id).label).toContain(`API город ${tag}`);
    expect((await call(putTerritory, "PUT", "/supplier/territory", { token: owner.token, body: { territoryIds: [] } })).status).toBe(400);
    expect((await call(putTerritory, "PUT", "/supplier/territory", { token: owner.token, body: { territoryIds: ["nope"] } })).status).toBe(422);
    // Чужой поставщик видит только своё
    expect((await call(getTerritory, "GET", "/supplier/territory", { token: rival.token })).body.territories.map((t: { territoryId: string }) => t.territoryId)).toEqual([territoryId]);
  });

  it("карта: магазины с долгом и заказы в пути", async () => {
    const debtor = await deliveredOrder(2, 2, 0, true);
    const shopUser = await newUser("API карта");
    const shop = await db.shop.create({ data: { name: `Киоск карта ${tag}`, phone: "+998901234567", address: "ул. Карта, 1", lat: 41.31, lng: 69.21, contactName: "Тест", territoryId, members: { create: { userId: shopUser.id, role: "OWNER" } } } });
    await addToCart(shop, supplierId, unitId, 1);
    const r = await checkout(shop, supplierId, place);
    if (!r.placed) throw new Error("not placed");
    await supplierOrderAction(supplierId, r.orderId, "accept", null, "SUPPLIER_OWNER");
    await makeReady(supplierId, r.orderId, "SUPPLIER_OWNER");
    await assignCourier(supplierId, r.orderId, courier.id, "SUPPLIER_OWNER");

    const m = await call(getMap, "GET", "/supplier/map", { token: owner.token });
    expect(m.status).toBe(200);
    expect(m.body.office).toMatchObject({ lat: 41.3, lng: 69.25 });
    expect(m.body.shops.find((s: { id: string }) => s.id === debtor.shop.id)).toMatchObject({ balance: 20000, tone: "due", lat: 41.3 });
    expect(m.body.deliveries.find((d: { id: string }) => d.id === r.orderId)).toMatchObject({ status: "ASSIGNED", shopName: shop.name, courier: { id: courier.id } });
    expect(m.body.territories.length).toBeGreaterThan(0);
    const other = await call(getMap, "GET", "/supplier/map", { token: rival.token });
    expect(other.body.shops).toHaveLength(0);
    expect(other.body.deliveries).toHaveLength(0);
  });

  it("журнал: страницы и только своя компания", async () => {
    const p1 = await call(getAudit, "GET", "/supplier/audit?limit=2&page=1", { token: owner.token });
    expect(p1.body).toMatchObject({ page: 1, limit: 2 });
    expect(p1.body.entries).toHaveLength(2);
    expect(p1.body.total).toBeGreaterThan(2);
    const p2 = await call(getAudit, "GET", "/supplier/audit?limit=2&page=2", { token: owner.token });
    expect(p2.body.entries[0].id).not.toBe(p1.body.entries[0].id);
    expect(p1.body.sections.length).toBeGreaterThan(5);
    const rivalLog = await call(getAudit, "GET", "/supplier/audit", { token: rival.token });
    expect(rivalLog.body.entries.every((e: { entityId: string | null }) => e.entityId !== supplierId)).toBe(true);
    expect((await call(getAudit, "GET", "/supplier/audit", { token: courier.token })).status).toBe(403);
  });
});
