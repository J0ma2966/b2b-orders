import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { addToCart, checkout } from "@/lib/orders";
import { applyStock } from "@/lib/stock";
import { GET as me } from "@/app/api/v1/me/route";
import { GET as suppliers } from "@/app/api/v1/shop/suppliers/route";
import { GET as catalog } from "@/app/api/v1/shop/suppliers/[id]/catalog/route";
import { GET as product } from "@/app/api/v1/shop/products/[id]/route";
import { GET as cart } from "@/app/api/v1/shop/cart/route";
import { GET as shopOrders } from "@/app/api/v1/shop/orders/route";
import { GET as shopOrder } from "@/app/api/v1/shop/orders/[id]/route";
import { GET as debts } from "@/app/api/v1/shop/debts/route";
import { GET as supplierOrders } from "@/app/api/v1/supplier/orders/route";
import { GET as supplierOrder } from "@/app/api/v1/supplier/orders/[id]/route";

// Поля, добавленные в /api/v1, чтобы приложение показывало то же, что сайт (OpenAPI 1.6.0)

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-7);
const actor = { userId: null, onBehalfOfUserId: null };
let n = 0;

type Handler = (r: Request, c: never) => Promise<Response>;
async function call(handler: Handler, url: string, token: string, params: Record<string, string> = {}) {
  const req = new Request(`http://localhost/api/v1${url}`, { headers: { authorization: `Bearer ${token}` } });
  current.headers = req.headers;
  const res = await handler(req, { params: Promise.resolve(params) } as never);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any };
}

async function newUser(name: string) {
  const user = await db.user.create({ data: { phone: `+99896${tag}${String(n++).padStart(2, "0")}`, fullName: name, passwordHash: await hashPassword("x-password-1") } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { id: user.id, token };
}

let territoryId = "";
let supplierId = "";
let productId = "";
let unitId = "";
let orderId = "";
let shopUser = { id: "", token: "" };
let owner = { id: "", token: "" };
let courier = { id: "", token: "" };

describe.skipIf(!enabled)("API v1: поля «как на сайте»", () => {
  beforeAll(async () => {
    territoryId = (await db.territory.create({ data: { name: `Район полей ${tag}`, type: "DISTRICT" } })).id;
    const s = await db.supplier.create({
      data: {
        legalName: `Поля ${tag}`, displayName: `Поля ${tag}`, inn: `6${tag}1`, legalAddress: "-", phone: "+998900000006", email: "p@t.uz", contactPerson: "-", officeAddress: "-",
        status: "ACTIVE", logoPath: "logos/test-logo.webp", commissionRate: 7.5, territories: { create: { territoryId } },
      },
    });
    supplierId = s.id;
    const p = await db.product.create({ data: { supplierId, name: "Мука API", weightKg: 1.5, units: { create: { kind: "PIECE", price: 3000 } } }, include: { units: true } });
    productId = p.id;
    unitId = p.units[0].id;
    await db.$transaction((tx) => applyStock(tx, { unitId, type: "INITIAL", qty: 100 }, actor));

    shopUser = await newUser("Магазин полей");
    owner = await newUser("Владелец полей");
    courier = await newUser("Доставщик полей");
    const shop = await db.shop.create({ data: { name: `Лавка полей ${tag}`, phone: "+998901234567", address: "ул. 1", lat: 41.3, lng: 69.2, contactName: "Тест", territoryId } });
    await db.shopMember.create({ data: { shopId: shop.id, userId: shopUser.id, role: "OWNER" } });
    await db.supplierMember.create({ data: { supplierId, userId: owner.id, role: "OWNER" } });
    await db.supplierMember.create({ data: { supplierId, userId: courier.id, role: "COURIER" } });

    await addToCart(shop, supplierId, unitId, 2);
    const r = await checkout(shop, supplierId, { paymentMethod: "CASH", deliveryAddress: "ул. 1", contactName: "Тест", contactPhone: "+998901234567", comment: "Позвонить за час" });
    if (!r.placed) throw new Error("not placed");
    orderId = r.orderId;
    await addToCart(shop, supplierId, unitId, 1);
    await db.shopAccount.upsert({ where: { shopId_supplierId: { shopId: shop.id, supplierId } }, create: { shopId: shop.id, supplierId }, update: {} });
    // Условия доставки задаём после оформления: дальше дату пришлось бы выбирать из списка
    await db.supplier.update({ where: { id: supplierId }, data: { orderCutoffHour: 16 } });
    await db.supplierTerritory.update({ where: { supplierId_territoryId: { supplierId, territoryId } }, data: { deliveryWeekdays: [1, 3, 5] } });
    await db.notification.createMany({ data: [{ userId: shopUser.id, type: "t", title: "Один" }, { userId: shopUser.id, type: "t", title: "Два", readAt: new Date() }] });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("/me: дата регистрации, непрочитанные, район магазина, логотип поставщика", async () => {
    const shop = await call(me, "/me", shopUser.token);
    expect(shop.body.user.createdAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    const unread = await db.notification.count({ where: { userId: shopUser.id, readAt: null } });
    expect(unread).toBeGreaterThanOrEqual(1);
    expect(shop.body.unreadNotifications).toBe(unread);
    expect(shop.body.shops[0].territory).toEqual({ id: territoryId, name: `Район полей ${tag}` });
    const sup = await call(me, "/me", owner.token);
    expect(sup.body.unreadNotifications).toBe(await db.notification.count({ where: { userId: owner.id, readAt: null } }));
    expect(sup.body.suppliers[0].logo).toBe("/files/logos/test-logo.webp");
  });

  it("магазин: дни доставки, час приёма, вес, логотипы в корзине, заказах и долгах", async () => {
    const list = await call(suppliers, "/shop/suppliers", shopUser.token);
    expect(list.body.suppliers.find((s: { id: string }) => s.id === supplierId)).toMatchObject({ deliveryWeekdays: [1, 3, 5], orderCutoffHour: 16, logo: "/files/logos/test-logo.webp" });
    const cat = await call(catalog, `/shop/suppliers/${supplierId}/catalog`, shopUser.token, { id: supplierId });
    expect(cat.body.supplier).toMatchObject({ deliveryWeekdays: [1, 3, 5], orderCutoffHour: 16 });
    expect(cat.body.products[0].weightKg).toBe(1.5);
    expect((await call(product, `/shop/products/${productId}`, shopUser.token, { id: productId })).body.product.weightKg).toBe(1.5);
    expect((await call(cart, "/shop/cart", shopUser.token)).body.carts[0].supplierLogo).toBe("/files/logos/test-logo.webp");
    expect((await call(shopOrders, "/shop/orders", shopUser.token)).body.orders[0].supplierLogo).toBe("/files/logos/test-logo.webp");
    const one = await call(shopOrder, `/shop/orders/${orderId}`, shopUser.token, { id: orderId });
    expect(one.body.order.supplierLogo).toBe("/files/logos/test-logo.webp");
    // Комиссия платформы магазину не приходит
    expect(one.body.order).not.toHaveProperty("commissionRate");
    expect((await call(debts, "/shop/debts", shopUser.token)).body.accounts[0].supplierLogo).toBe("/files/logos/test-logo.webp");
  });

  it("поставщик: комментарий магазина в списке, комиссия в заказе", async () => {
    const list = await call(supplierOrders, "/supplier/orders", owner.token);
    expect(list.body.orders[0]).toMatchObject({ id: orderId, comment: "Позвонить за час" });
    expect(list.body.orders[0]).not.toHaveProperty("commissionRate");
    const one = await call(supplierOrder, `/supplier/orders/${orderId}`, owner.token, { id: orderId });
    expect(one.body.order).toMatchObject({ comment: "Позвонить за час", commissionRate: 7.5 });
    // Доставщику кабинет поставщика (и комиссия) недоступен
    expect((await call(supplierOrder, `/supplier/orders/${orderId}`, courier.token, { id: orderId })).status).toBe(403);
  });
});
