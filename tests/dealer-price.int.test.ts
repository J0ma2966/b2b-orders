import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));
vi.mock("@/lib/stock", async (orig) => ({ ...(await orig<object>()), currentActor: async () => ({ userId: null, onBehalfOfUserId: null }) }));

import { db } from "@/lib/db";
import { dealerMarkups } from "@/lib/dealer-price";
import { shopCatalog } from "@/lib/shop-catalog";
import { addToCart } from "@/lib/orders";

// Цена дилера: поставщик продаёт через дилеров, район магазина закреплён за дилером с наценкой 10% —
// магазин видит и кладёт в корзину цену дилера; в другом районе — цена завода.

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-7);
let supplierId = "";
let dealerDistrict = "";
let otherDistrict = "";
let shopInDealer = { id: "", territoryId: "", isBlocked: false };
let unitId = "";

describe.skipIf(!enabled)("цена дилера для магазинов", () => {
  beforeAll(async () => {
    const city = await db.territory.create({ data: { name: `Город дилера ${tag}`, type: "CITY" } });
    dealerDistrict = (await db.territory.create({ data: { name: `Район дилера ${tag}`, type: "DISTRICT", parentId: city.id } })).id;
    otherDistrict = (await db.territory.create({ data: { name: `Свой район ${tag}`, type: "DISTRICT", parentId: city.id } })).id;
    const owner = await db.user.create({ data: { phone: `+99896${tag}01`, fullName: "Завод", passwordHash: "x" } });
    const dealer = await db.user.create({ data: { phone: `+99896${tag}02`, fullName: "Дилер", passwordHash: "x" } });
    const s = await db.supplier.create({
      data: {
        legalName: `Завод ${tag}`, displayName: `Завод ${tag}`, inn: `7${tag}1`, legalAddress: "-", phone: "+998900000007", email: "z@t.uz", contactPerson: "-", officeAddress: "-",
        status: "ACTIVE", salesMode: "DEALERS",
        territories: { create: [{ territoryId: dealerDistrict }, { territoryId: otherDistrict }] },
        members: { create: [{ userId: owner.id, role: "OWNER" }, { userId: dealer.id, role: "COURIER" }] },
      },
    });
    supplierId = s.id;
    await db.dealer.create({ data: { supplierId, userId: dealer.id, markupPercent: 10 } });
    await db.deliveryAssignment.create({ data: { supplierId, territoryId: dealerDistrict, courierId: dealer.id, weekdays: [] } });
    const product = await db.product.create({
      data: { supplierId, name: `Пломбир ${tag}`, units: { create: { kind: "PIECE", price: 10000, physicalQty: 100 } } },
      include: { units: true },
    });
    unitId = product.units[0].id;
    const shop = await db.shop.create({ data: { name: `Киоск дилера ${tag}`, phone: "+998901234560", address: "-", lat: 41.3, lng: 69.2, contactName: "Т", territoryId: dealerDistrict } });
    shopInDealer = { id: shop.id, territoryId: dealerDistrict, isBlocked: false };
  });

  afterAll(async () => {
    if (!supplierId) return;
    await db.order.deleteMany({ where: { supplierId } });
    await db.shop.deleteMany({ where: { id: shopInDealer.id } });
    await db.supplier.delete({ where: { id: supplierId } });
  });

  it("наценка дилера — только в его районе", async () => {
    expect((await dealerMarkups(dealerDistrict)).get(supplierId)).toBe(10);
    expect((await dealerMarkups(otherDistrict)).has(supplierId)).toBe(false);
  });

  it("магазин в районе дилера видит цену дилера и кладёт её в корзину", async () => {
    const { products } = await shopCatalog(supplierId, { skip: 0, take: 10, shopId: shopInDealer.id });
    expect(Number(products[0].units[0].price)).toBe(11000);
    await addToCart(shopInDealer, supplierId, unitId, 2);
    const item = await db.orderItem.findFirstOrThrow({ where: { productUnitId: unitId, order: { shopId: shopInDealer.id } } });
    expect(Number(item.price)).toBe(11000);
  });

  it("если поставщик продаёт не через дилеров — цена завода", async () => {
    await db.supplier.update({ where: { id: supplierId }, data: { salesMode: "COURIERS" } });
    expect((await dealerMarkups(dealerDistrict)).has(supplierId)).toBe(false);
    await db.supplier.update({ where: { id: supplierId }, data: { salesMode: "DEALERS" } });
  });
});
