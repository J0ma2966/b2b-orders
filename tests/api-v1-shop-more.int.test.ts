import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Обработчики читают сессию из заголовка запроса и через next/headers (общий код: аудит, журнал).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { notifyUsers } from "@/lib/notify";
import { GET as listNotifications } from "@/app/api/v1/notifications/route";
import { POST as readNotifications } from "@/app/api/v1/notifications/read/route";
import { GET as territories } from "@/app/api/v1/territories/route";
import { GET as getProfile, PUT as putProfile } from "@/app/api/v1/shop/profile/route";
import { GET as getTeam, POST as addStaff } from "@/app/api/v1/shop/team/route";
import { PUT as setStaff } from "@/app/api/v1/shop/team/[memberId]/route";
import { POST as resetStaff } from "@/app/api/v1/shop/team/[memberId]/reset-password/route";
import { POST as askOwner } from "@/app/api/v1/shop/cart/ask-owner/route";
import { GET as listReplacements, POST as createReplacement } from "@/app/api/v1/shop/replacements/route";
import { GET as getReplacement } from "@/app/api/v1/shop/replacements/[id]/route";
import { POST as cancelReplacement } from "@/app/api/v1/shop/replacements/[id]/cancel/route";
import { GET as replaceable } from "@/app/api/v1/shop/orders/[id]/replaceable/route";

// Мобильное API: уведомления, замены, профиль и сотрудники магазина, справочник территорий

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-7);
let n = 0;

type Handler = (r: Request, c: never) => Promise<Response>;
type Opts = { token?: string; body?: unknown; form?: FormData; key?: string; params?: Record<string, string>; lang?: string; headers?: Record<string, string> };
async function call(handler: Handler, method: string, url: string, opts: Opts = {}) {
  const headers: Record<string, string> = { ...opts.headers };
  if (!opts.form) headers["content-type"] = "application/json";
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.key) headers["idempotency-key"] = opts.key;
  if (opts.lang) headers["accept-language"] = opts.lang;
  const req = new Request(`http://localhost/api/v1${url}`, { method, headers, body: opts.form ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)) });
  current.headers = req.headers;
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) } as never);
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (text ? JSON.parse(text) : null) as any, headers: res.headers, replay: res.headers.get("Idempotent-Replay") };
}

let regionId = "";
let territoryId = "";
let otherTerritoryId = "";
let supplierId = "";
let unitId = "";
let supplierOwnerId = "";

async function newUser() {
  const user = await db.user.create({ data: { phone: `+99894${tag}${String(n++).padStart(2, "0")}`, fullName: "API тест", passwordHash: await hashPassword("x-password-1") } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { user, token };
}

async function newShop(role: "OWNER" | "STAFF" = "OWNER") {
  const { user, token } = await newUser();
  const shop = await db.shop.create({
    data: { name: `Магазин ${tag}-${n}`, phone: "+998901234567", address: "ул. Тестовая, 1", lat: 41.3, lng: 69.2, contactName: "Тест", territoryId, members: { create: { userId: user.id, role } } },
  });
  return { user, token, shop };
}

// Полученный заказ: 10 шт. заказано, 8 принято
async function receivedOrder(shopId: string, status: "COMPLETED" | "IN_TRANSIT" = "COMPLETED") {
  return db.order.create({
    data: {
      supplierId,
      shopId,
      status,
      number: 900_000_000 + Math.floor(Math.random() * 90_000_000),
      total: 80000,
      items: { create: { productUnitId: unitId, productName: "Сок API", unitLabel: "шт", price: 10000, qty: 10, deliveredQty: 10, acceptedQty: status === "COMPLETED" ? 8 : null } },
    },
    include: { items: true },
  });
}

const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");

describe.skipIf(!enabled)("API v1: уведомления, замены, профиль и сотрудники магазина", () => {
  beforeAll(async () => {
    process.env.UPLOAD_DIR = await mkdtemp(path.join(os.tmpdir(), "api-more-"));
    const country = await db.territory.create({ data: { name: `Страна ${tag}`, type: "COUNTRY" } });
    const region = await db.territory.create({ data: { name: `Регион ${tag}`, type: "REGION", parentId: country.id } });
    regionId = region.id;
    territoryId = (await db.territory.create({ data: { name: `Район ${tag}`, type: "DISTRICT", parentId: region.id } })).id;
    otherTerritoryId = (await db.territory.create({ data: { name: `Район-2 ${tag}`, type: "DISTRICT", parentId: region.id } })).id;
    const s = await db.supplier.create({
      data: { legalName: `Поставщик ${tag}`, displayName: `Поставщик ${tag}`, inn: `6${tag}1`, legalAddress: "-", phone: "+998900000003", email: "s@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE", territories: { create: { territoryId } } },
    });
    supplierId = s.id;
    const p = await db.product.create({ data: { supplierId, name: "Сок API", allowReplacement: true, units: { create: { kind: "PIECE", price: 10000 } } }, include: { units: true } });
    supplierOwnerId = (await newUser()).user.id;
    await db.supplierMember.create({ data: { supplierId, userId: supplierOwnerId, role: "OWNER" } });
    unitId = p.units[0].id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  // ───────────── Уведомления ─────────────

  it("уведомления: список, переводы, синхронизация по since, прочитано", async () => {
    const { user, token } = await newUser();
    await notifyUsers([user.id], { type: "test.a", title: "Заявка отправлена поставщику", link: "/shop/replacements", entity: "Replacement", entityId: "r1" });
    await notifyUsers([user.id], { type: "test.b", title: "Уведомлений пока нет" });

    const r = await call(listNotifications, "GET", "/notifications", { token });
    expect(r.status).toBe(200);
    expect(r.body.unreadCount).toBe(2);
    expect(r.body.notifications).toHaveLength(2);
    expect(r.body.notifications[1]).toMatchObject({ type: "test.a", entity: "Replacement", entityId: "r1", read: false, link: "/shop/replacements" });
    expect(r.body.unreadIds).toBeUndefined();

    const uz = await call(listNotifications, "GET", "/notifications", { token, lang: "uz" });
    expect(uz.body.notifications[1].title).not.toBe("Заявка отправлена поставщику");

    // Страницы
    const p1 = await call(listNotifications, "GET", "/notifications?limit=1", { token });
    expect(p1.body.notifications).toHaveLength(1);
    expect(p1.body.nextCursor).toBeTruthy();
    const p2 = await call(listNotifications, "GET", `/notifications?limit=1&cursor=${p1.body.nextCursor}`, { token });
    expect(p2.body.notifications[0].id).not.toBe(p1.body.notifications[0].id);
    expect(p2.body.nextCursor).toBeNull();

    // Прочитали одно на «другом телефоне»: синхронизация с since отдаёт только новое и список непрочитанных
    const since = r.body.serverTime;
    const first = r.body.notifications[1].id;
    const read = await call(readNotifications, "POST", "/notifications/read", { token, body: { ids: [first] } });
    expect(read.body).toEqual({ marked: 1, unreadCount: 1 });
    expect((await call(readNotifications, "POST", "/notifications/read", { token, body: { ids: [first] } })).body).toEqual({ marked: 0, unreadCount: 1 });
    await notifyUsers([user.id], { type: "test.c", title: "Новое" });
    const sync = await call(listNotifications, "GET", `/notifications?since=${since}`, { token });
    expect(sync.body.notifications.map((x: { type: string }) => x.type)).toEqual(["test.c"]);
    expect(sync.body.unreadIds).toHaveLength(2);
    expect(sync.body.unreadIds).not.toContain(first);

    const unreadOnly = await call(listNotifications, "GET", "/notifications?unread=1", { token });
    expect(unreadOnly.body.notifications).toHaveLength(2);

    // Чужие уведомления не трогаются
    const other = await newUser();
    await call(readNotifications, "POST", "/notifications/read", { token: other.token, body: { all: true } });
    expect((await call(listNotifications, "GET", "/notifications", { token })).body.unreadCount).toBe(2);
    const all = await call(readNotifications, "POST", "/notifications/read", { token, body: { all: true } });
    expect(all.body).toEqual({ marked: 2, unreadCount: 0 });

    expect((await call(readNotifications, "POST", "/notifications/read", { token, body: {} })).status).toBe(400);
    expect((await call(listNotifications, "GET", "/notifications")).status).toBe(401);
  });

  // ───────────── Территории ─────────────

  it("территории: без входа, с ETag и 304", async () => {
    const r = await call(territories, "GET", "/territories");
    expect(r.status).toBe(200);
    const mine = r.body.territories.find((x: { id: string }) => x.id === territoryId);
    expect(mine).toMatchObject({ parentId: regionId, type: "DISTRICT", selectable: true });
    expect(r.body.territories.find((x: { type: string }) => x.type === "COUNTRY").selectable).toBe(false);
    const etag = r.headers.get("etag")!;
    expect(etag).toBeTruthy();
    const again = await call(territories, "GET", "/territories", { headers: { "if-none-match": etag } });
    expect(again.status).toBe(304);
    expect(again.body).toBeNull();
  });

  // ───────────── Профиль магазина ─────────────

  it("профиль: читают все, меняет владелец; проверка полей и территории; фото multipart", async () => {
    const owner = await newShop();
    const staff = await newUser();
    await db.shopMember.create({ data: { shopId: owner.shop.id, userId: staff.user.id, role: "STAFF" } });

    const g = await call(getProfile, "GET", "/shop/profile", { token: staff.token });
    expect(g.status).toBe(200);
    expect(g.body.shop).toMatchObject({ id: owner.shop.id, canEdit: false, territoryId });
    expect(g.body.shop.territoryLabel).toContain(`Район ${tag}`);

    const body = { name: "Новое имя", inn: "123456789", phone: "90 111-22-33", phone2: "", contactName: "Иван", address: "ул. Новая, 5", territoryId: otherTerritoryId, lat: 41.31, lng: 69.21 };
    const denied = await call(putProfile, "PUT", "/shop/profile", { token: staff.token, body });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("owner_only");

    const bad = await call(putProfile, "PUT", "/shop/profile", { token: owner.token, body: { ...body, phone: "123", inn: "12", lat: 0 } });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(["inn", "lat", "phone"]);

    const country = await db.territory.findFirstOrThrow({ where: { name: `Страна ${tag}` } });
    const badTerritory = await call(putProfile, "PUT", "/shop/profile", { token: owner.token, body: { ...body, territoryId: country.id } });
    expect(badTerritory.status).toBe(400);
    expect(badTerritory.body.error.fields.territoryId).toBeTruthy();

    const okRes = await call(putProfile, "PUT", "/shop/profile", { token: owner.token, body });
    expect(okRes.status).toBe(200);
    expect(okRes.body).toMatchObject({ changed: true, shop: { name: "Новое имя", inn: "123456789", phone: "+998901112233", phone2: null, territoryId: otherTerritoryId, canEdit: true } });
    // Повтор ничего не меняет
    expect((await call(putProfile, "PUT", "/shop/profile", { token: owner.token, body })).body.changed).toBe(false);
    expect(await db.auditLog.count({ where: { entity: "Shop", entityId: owner.shop.id, action: "profile.update" } })).toBe(1);

    const form = new FormData();
    for (const [k, v] of Object.entries(body)) form.set(k, String(v));
    form.set("photo", new File([PNG], "shop.png", { type: "image/png" }));
    const withPhoto = await call(putProfile, "PUT", "/shop/profile", { token: owner.token, form });
    expect(withPhoto.status).toBe(200);
    expect(withPhoto.body.shop.photos).toHaveLength(1);
    expect(withPhoto.body.shop.photos[0]).toMatch(/^\/files\/shops\//);

    const notImage = new FormData();
    for (const [k, v] of Object.entries(body)) notImage.set(k, String(v));
    notImage.set("photo", new File(["hello"], "x.txt", { type: "text/plain" }));
    const rejected = await call(putProfile, "PUT", "/shop/profile", { token: owner.token, form: notImage });
    expect(rejected.status).toBe(400);
    expect(rejected.body.error.code).toBe("upload_rejected");
  });

  // ───────────── Сотрудники ─────────────

  it("сотрудники: добавить, отключить/включить, новый пароль; только владелец", async () => {
    const owner = await newShop();
    const staffOnly = await newShop("STAFF");
    expect((await call(getTeam, "GET", "/shop/team", { token: staffOnly.token })).body.error.code).toBe("owner_only");

    const phone = `+99893${tag.slice(-5)}${String(n++).padStart(2, "0")}`;
    const add = await call(addStaff, "POST", "/shop/team", { token: owner.token, body: { fullName: "Продавец", phone } });
    expect(add.status).toBe(201);
    expect(add.body.tempPassword).toMatch(/.{8,}/);
    const member = add.body.members.find((m: { id: string }) => m.id === add.body.memberId);
    expect(member).toMatchObject({ role: "STAFF", isActive: true, mustChangePassword: true, phone });

    const dup = await call(addStaff, "POST", "/shop/team", { token: owner.token, body: { fullName: "Продавец", phone } });
    expect(dup.status).toBe(400);
    expect(dup.body.error.fields.phone[0]).toBe("Этот пользователь уже в команде");
    expect((await call(addStaff, "POST", "/shop/team", { token: owner.token, body: { fullName: "", phone: "1" } })).body.error.fields).toHaveProperty("phone");

    // Сотрудник вошёл; отключение закрывает ему магазин
    const staffUser = await db.user.findUniqueOrThrow({ where: { phone } });
    const { token: staffToken } = await issueSession(staffUser.id, { activeShopId: owner.shop.id }, { ip: null, userAgent: "test" });
    await db.user.update({ where: { id: staffUser.id }, data: { mustChangePassword: false } });
    expect((await call(getProfile, "GET", "/shop/profile", { token: staffToken })).status).toBe(200);
    const off = await call(setStaff, "PUT", `/shop/team/${member.id}`, { token: owner.token, params: { memberId: member.id }, body: { isActive: false } });
    expect(off.status).toBe(200);
    expect(off.body.members.find((m: { id: string }) => m.id === member.id).isActive).toBe(false);
    // Повтор того же состояния не переключает обратно
    const offAgain = await call(setStaff, "PUT", `/shop/team/${member.id}`, { token: owner.token, params: { memberId: member.id }, body: { isActive: false } });
    expect(offAgain.body.members.find((m: { id: string }) => m.id === member.id).isActive).toBe(false);
    expect((await call(getProfile, "GET", "/shop/profile", { token: staffToken })).body.error.code).toBe("no_shop");
    const on = await call(setStaff, "PUT", `/shop/team/${member.id}`, { token: owner.token, params: { memberId: member.id }, body: { isActive: true } });
    expect(on.body.members.find((m: { id: string }) => m.id === member.id).isActive).toBe(true);

    // Владельца и чужих сотрудников трогать нельзя
    const ownerMember = add.body.members.find((m: { role: string }) => m.role === "OWNER");
    expect((await call(setStaff, "PUT", "/shop/team/x", { token: owner.token, params: { memberId: ownerMember.id }, body: { isActive: false } })).status).toBe(404);
    const otherOwner = await newShop();
    expect((await call(setStaff, "PUT", "/shop/team/x", { token: otherOwner.token, params: { memberId: member.id }, body: { isActive: false } })).status).toBe(404);
    expect((await call(resetStaff, "POST", "/shop/team/x/reset-password", { token: otherOwner.token, params: { memberId: member.id } })).status).toBe(404);

    const reset = await call(resetStaff, "POST", "/shop/team/x/reset-password", { token: owner.token, params: { memberId: member.id } });
    expect(reset.status).toBe(200);
    expect(reset.body.tempPassword).toBeTruthy();
    expect(reset.body.tempPassword).not.toBe(add.body.tempPassword);
    // Старые сессии сотрудника закрыты
    expect((await call(getProfile, "GET", "/shop/profile", { token: staffToken })).status).toBe(401);
  });

  it("сотрудник просит владельца оформить корзину: уведомление не чаще раза в 10 минут", async () => {
    const owner = await newShop();
    const staff = await newUser();
    await db.shopMember.create({ data: { shopId: owner.shop.id, userId: staff.user.id, role: "STAFF" } });
    expect((await call(askOwner, "POST", "/shop/cart/ask-owner", { token: staff.token, body: { supplierId } })).status).toBe(422);
    await db.order.create({ data: { supplierId, shopId: owner.shop.id, status: "DRAFT", total: 10000, items: { create: { productUnitId: unitId, productName: "Сок API", unitLabel: "шт", price: 10000, qty: 1 } } } });
    const first = await call(askOwner, "POST", "/shop/cart/ask-owner", { token: staff.token, body: { supplierId } });
    expect(first.body).toEqual({ sent: true });
    expect((await call(askOwner, "POST", "/shop/cart/ask-owner", { token: staff.token, body: { supplierId } })).body).toEqual({ sent: false });
    const note = await db.notification.findFirst({ where: { userId: owner.user.id, type: "cart.ask_owner" } });
    expect(note?.link).toBe(`/shop/cart/${supplierId}`);
  });

  // ───────────── Замены ─────────────

  it("замены: что можно заменить, заявка с фото, повтор по ключу, лимит количества, отмена", async () => {
    const { token, shop } = await newShop();
    const order = await receivedOrder(shop.id);
    const itemId = order.items[0].id;

    const opts = await call(replaceable, "GET", "/shop/orders/x/replaceable", { token, params: { id: order.id } });
    expect(opts.status).toBe(200);
    expect(opts.body).toMatchObject({ received: true, items: [{ orderItemId: itemId, maxQty: 8, fraction: false }] });
    expect(opts.body.reasons.map((r: { value: string }) => r.value)).toContain("Брак");
    expect(opts.body.reasons.find((r: { value: string }) => r.value === "Другое").needsComment).toBe(true);

    const inTransit = await receivedOrder(shop.id, "IN_TRANSIT");
    expect((await call(replaceable, "GET", "/shop/orders/x/replaceable", { token, params: { id: inTransit.id } })).body).toMatchObject({ received: false, items: [] });

    const base = { orderId: order.id, orderItemId: itemId, qty: 3, reason: "Брак" };
    expect((await call(createReplacement, "POST", "/shop/replacements", { token, body: base })).body.error.code).toBe("idempotency_key_required");
    const other = await call(createReplacement, "POST", "/shop/replacements", { token, key: `rep-${tag}-0`, body: { ...base, reason: "Другое" } });
    expect(other.status).toBe(400);
    expect(other.body.error.fields.comment).toBeTruthy();

    const form = new FormData();
    for (const [k, v] of Object.entries(base)) form.set(k, String(v));
    form.set("comment", "Вздулась упаковка");
    form.append("photos", new File([PNG], "a.png", { type: "image/png" }));
    const created = await call(createReplacement, "POST", "/shop/replacements", { token, key: `rep-${tag}-1`, form });
    expect(created.status).toBe(201);
    expect(created.body.replacement).toMatchObject({ status: "NEW", qty: 3, reason: "Брак", orderNumber: order.number, canCancel: true, comment: "Вздулась упаковка" });
    expect(created.body.replacement.photos).toHaveLength(1);

    // Ответ потерялся — повтор с тем же ключом не создаёт вторую заявку
    const form2 = new FormData();
    for (const [k, v] of Object.entries(base)) form2.set(k, String(v));
    const replay = await call(createReplacement, "POST", "/shop/replacements", { token, key: `rep-${tag}-1`, form: form2 });
    expect(replay.replay).toBe("true");
    expect(replay.body.replacement.id).toBe(created.body.replacement.id);
    expect(await db.replacement.count({ where: { orderItemId: itemId } })).toBe(1);

    // Больше принятого нельзя
    const tooMuch = await call(createReplacement, "POST", "/shop/replacements", { token, key: `rep-${tag}-2`, body: { ...base, qty: 6 } });
    expect(tooMuch.status).toBe(422);
    expect((await call(replaceable, "GET", "/shop/orders/x/replaceable", { token, params: { id: order.id } })).body.items[0].maxQty).toBe(5);

    // Поставщик получил уведомление
    expect(await db.notification.count({ where: { userId: supplierOwnerId, type: "replacement.new", entityId: created.body.replacement.id } })).toBe(1);

    const id = created.body.replacement.id;
    const list = await call(listReplacements, "GET", "/shop/replacements", { token });
    expect(list.body.replacements.map((r: { id: string }) => r.id)).toEqual([id]);
    expect(list.body.reasons.length).toBeGreaterThan(0);
    const since = list.body.serverTime;
    expect((await call(listReplacements, "GET", `/shop/replacements?since=${since}`, { token })).body.replacements).toHaveLength(0);

    // Чужой магазин заявку не видит и не отменяет
    const stranger = await newShop();
    expect((await call(getReplacement, "GET", "/shop/replacements/x", { token: stranger.token, params: { id } })).status).toBe(404);
    expect((await call(cancelReplacement, "POST", "/shop/replacements/x/cancel", { token: stranger.token, params: { id } })).status).toBe(404);
    expect((await call(replaceable, "GET", "/shop/orders/x/replaceable", { token: stranger.token, params: { id: order.id } })).status).toBe(404);
    expect((await call(createReplacement, "POST", "/shop/replacements", { token: stranger.token, key: `rep-${tag}-3`, body: base })).status).toBe(422);

    const cancelled = await call(cancelReplacement, "POST", "/shop/replacements/x/cancel", { token, params: { id } });
    expect(cancelled.body.replacement).toMatchObject({ status: "CANCELLED", canCancel: false });
    expect((await call(cancelReplacement, "POST", "/shop/replacements/x/cancel", { token, params: { id } })).status).toBe(200);
    const changed = await call(listReplacements, "GET", `/shop/replacements?since=${since}`, { token });
    expect(changed.body.replacements.map((r: { status: string }) => r.status)).toEqual(["CANCELLED"]);
    // Отменённая не занимает количество
    expect((await call(replaceable, "GET", "/shop/orders/x/replaceable", { token, params: { id: order.id } })).body.items[0].maxQty).toBe(8);

    // Рассмотренную отменить нельзя
    const r2 = await call(createReplacement, "POST", "/shop/replacements", { token, key: `rep-${tag}-4`, body: base });
    await db.replacement.update({ where: { id: r2.body.replacement.id }, data: { status: "APPROVED" } });
    expect((await call(cancelReplacement, "POST", "/shop/replacements/x/cancel", { token, params: { id: r2.body.replacement.id } })).status).toBe(422);
  });
});
