import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => current.headers,
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { suggestedCourier } from "@/lib/orders";
import { supplierTermsForShop } from "@/lib/supplier-terms";
import { GET as getTerritory } from "@/app/api/v1/supplier/territory/route";
import { PUT as putSplit } from "@/app/api/v1/supplier/territory/split/route";
import { PUT as putSchedule } from "@/app/api/v1/supplier/territory/schedule/route";
import { PUT as putTerms } from "@/app/api/v1/supplier/territory/terms/route";
import { GET as courierSchedule } from "@/app/api/v1/courier/schedule/route";
import { GET as shopDays } from "@/app/api/v1/shop/delivery-days/route";
import { GET as shopSuppliers } from "@/app/api/v1/shop/suppliers/route";
import { PUT as putCourier } from "@/app/api/v1/supplier/couriers/[id]/schedule/route";

// Расписание доставки: районы делятся между доставщиками, у каждого свои дни;
// магазин видит дни своего района, доставщик — своё расписание.

const enabled = !!process.env.TEST_DATABASE_URL;
const tag = String(Date.now()).slice(-7);
let n = 0;

type Handler = (r: Request, c: never) => Promise<Response>;
async function call(handler: Handler, method: string, url: string, opts: { token?: string; body?: unknown; params?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const req = new Request(`http://localhost/api/v1${url}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  current.headers = req.headers;
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) } as never);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any };
}

async function newUser(name: string) {
  const user = await db.user.create({ data: { phone: `+99897${tag}${String(n++).padStart(2, "0")}`, fullName: name, passwordHash: await hashPassword("x-password-1") } });
  const { token } = await issueSession(user.id, {}, { ip: null, userAgent: "test" });
  return { id: user.id, token };
}

let districtId = "";
let otherDistrictId = "";
let supplierId = "";
let shopId = "";
let owner = { id: "", token: "" };
let alisher = { id: "", token: "" };
let bakhtiyor = { id: "", token: "" };
let shopUser = { id: "", token: "" };

// Ближайшая дата с этим днём недели (1 — пн … 7 — вс)
function nextWeekday(wd: number) {
  const d = new Date(Date.UTC(2027, 0, 4)); // понедельник
  d.setUTCDate(d.getUTCDate() + wd - 1);
  return d;
}

describe.skipIf(!enabled)("расписание доставки", () => {
  beforeAll(async () => {
    const city = await db.territory.create({ data: { name: `Город расписания ${tag}`, type: "CITY" } });
    districtId = (await db.territory.create({ data: { name: `Чиланзар ${tag}`, type: "DISTRICT", parentId: city.id } })).id;
    otherDistrictId = (await db.territory.create({ data: { name: `Юнусабад ${tag}`, type: "DISTRICT", parentId: city.id } })).id;
    owner = await newUser("Владелец расписания");
    alisher = await newUser("Алишер");
    bakhtiyor = await newUser("Бахтиёр");
    const s = await db.supplier.create({
      data: {
        legalName: `Расписание ${tag}`, displayName: `Расписание ${tag}`, inn: `5${tag}1`, legalAddress: "-", phone: "+998900000005", email: "r@t.uz", contactPerson: "-", officeAddress: "-", status: "ACTIVE",
        territories: { create: [{ territoryId: districtId }, { territoryId: otherDistrictId }] },
        members: { create: [{ userId: owner.id, role: "OWNER" }, { userId: alisher.id, role: "COURIER" }, { userId: bakhtiyor.id, role: "COURIER" }] },
      },
    });
    supplierId = s.id;
    shopUser = await newUser("Магазин расписания");
    const shop = await db.shop.create({ data: { name: `Киоск расписания ${tag}`, phone: "+998901234567", address: "-", lat: 41.3, lng: 69.2, contactName: "Т", territoryId: districtId, members: { create: { userId: shopUser.id, role: "OWNER" } } } });
    shopId = shop.id;
    await db.shopAccount.create({ data: { shopId, supplierId } });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("новый поставщик принимает заказы до 17:00", async () => {
    const s = await db.supplier.findUniqueOrThrow({ where: { id: supplierId } });
    expect(s.orderCutoffHour).toBe(17);
  });

  it("шаг 2: делим районы между доставщиками", async () => {
    const r = await call(putSplit, "PUT", "/supplier/territory/split", {
      token: owner.token,
      body: { territories: [{ territoryId: districtId, courierIds: [alisher.id, bakhtiyor.id] }, { territoryId: otherDistrictId, courierIds: [bakhtiyor.id] }] },
    });
    expect(r.status).toBe(200);
    expect(r.body.changed).toBe(true);
    expect(r.body.schedule).toHaveLength(3);
    expect(r.body.schedule.every((a: { weekdays: number[] }) => a.weekdays.length === 0)).toBe(true);
    // Чужой человек — не доставщик команды
    const bad = await call(putSplit, "PUT", "/supplier/territory/split", { token: owner.token, body: { territories: [{ territoryId: districtId, courierIds: [shopUser.id] }] } });
    expect(bad.status).toBe(422);
  });

  it("шаг 3: дни доставщиков, итог для магазина, уведомления", async () => {
    const r = await call(putSchedule, "PUT", "/supplier/territory/schedule", {
      token: owner.token,
      body: {
        rows: [
          { territoryId: districtId, courierId: alisher.id, weekdays: [4, 1] },
          { territoryId: districtId, courierId: bakhtiyor.id, weekdays: [2] },
          { territoryId: otherDistrictId, courierId: bakhtiyor.id, weekdays: [3, 5] },
        ],
        orderCutoffHour: 16,
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.orderCutoffHour).toBe(16);
    const chil = r.body.territories.find((x: { territoryId: string }) => x.territoryId === districtId);
    expect(chil).toMatchObject({ weekdays: [1, 2, 4], courierId: alisher.id });

    const terms = await supplierTermsForShop(db, supplierId, districtId);
    expect(terms.weekdays).toEqual([1, 2, 4]);
    expect(terms.cutoffHour).toBe(16);

    const courierNotes = await db.notification.findMany({ where: { userId: { in: [alisher.id, bakhtiyor.id] }, type: "schedule.changed" } });
    expect(new Set(courierNotes.map((x) => x.userId))).toEqual(new Set([alisher.id, bakhtiyor.id]));
    expect(await db.notification.count({ where: { userId: owner.id, type: "schedule.changed" } })).toBe(0);
    const shopNote = await db.notification.findFirstOrThrow({ where: { userId: shopUser.id, type: "schedule.changed" } });
    expect(shopNote).toMatchObject({ title: `Поставщик Расписание ${tag} изменил дни доставки`, body: "Теперь: Пн · Вт · Чт", link: "/shop/delivery-days" });
  });

  it("один день района у двух доставщиков — ошибка", async () => {
    const r = await call(putSchedule, "PUT", "/supplier/territory/schedule", {
      token: owner.token,
      body: { rows: [{ territoryId: districtId, courierId: alisher.id, weekdays: [1] }, { territoryId: districtId, courierId: bakhtiyor.id, weekdays: [1] }] },
    });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toContain("Пн отмечен и у Алишер, и у Бахтиёр");
  });

  it("готовый заказ предлагает доставщика по дню доставки", async () => {
    expect(await suggestedCourier(supplierId, districtId, nextWeekday(2))).toBe(bakhtiyor.id);
    expect(await suggestedCourier(supplierId, districtId, nextWeekday(1))).toBe(alisher.id);
    expect(await suggestedCourier(supplierId, districtId, null)).toBe(alisher.id);
  });

  it("доставщик видит своё расписание", async () => {
    await db.session.updateMany({ where: { userId: bakhtiyor.id }, data: { activeSupplierId: supplierId } });
    const r = await call(courierSchedule, "GET", "/courier/schedule", { token: bakhtiyor.token });
    expect(r.status).toBe(200);
    const day = (wd: number) => r.body.days.find((d: { weekday: number }) => d.weekday === wd).places.map((p: { territoryId: string }) => p.territoryId);
    expect(day(2)).toEqual([districtId]);
    expect(day(3)).toEqual([otherDistrictId]);
    expect(day(1)).toEqual([]);
  });

  it("магазин видит дни доставки своего района", async () => {
    const list = await call(shopSuppliers, "GET", "/shop/suppliers", { token: shopUser.token });
    const sup = list.body.suppliers.find((s: { id: string }) => s.id === supplierId);
    expect(sup).toMatchObject({ deliveryWeekdays: [1, 2, 4], orderCutoffHour: 16 });
    expect([1, 2, 4]).toContain(new Date(sup.nextDeliveryDate).getUTCDay() || 7);

    const r = await call(shopDays, "GET", "/shop/delivery-days", { token: shopUser.token });
    expect(r.status).toBe(200);
    expect(r.body.days).toHaveLength(7);
    for (const d of r.body.days) {
      const has = d.suppliers.some((s: { id: string }) => s.id === supplierId);
      expect(has).toBe([1, 2, 4].includes(d.weekday));
    }
    // Сегодня заказать уже нельзя: приём заказов до 16:00 — доставка не раньше завтра
    expect(r.body.days[0].suppliers.find((s: { id: string }) => s.id === supplierId)?.canOrder ?? false).toBe(false);
  });

  it("снятый с района доставщик теряет его дни; старый PUT /terms работает", async () => {
    const r = await call(putSplit, "PUT", "/supplier/territory/split", { token: owner.token, body: { territories: [{ territoryId: districtId, courierIds: [alisher.id] }] } });
    expect(r.body.territories.find((x: { territoryId: string }) => x.territoryId === districtId)).toMatchObject({ weekdays: [1, 4], courierId: alisher.id });
    expect(r.body.schedule.filter((a: { territoryId: string }) => a.territoryId === districtId)).toEqual([{ territoryId: districtId, courierId: alisher.id, weekdays: [1, 4] }]);

    const t = await call(putTerms, "PUT", "/supplier/territory/terms", { token: owner.token, body: { territories: [{ territoryId: otherDistrictId, weekdays: [6], courierId: null }] } });
    expect(t.status).toBe(200);
    expect(t.body.territories.find((x: { territoryId: string }) => x.territoryId === otherDistrictId)).toMatchObject({ weekdays: [6], courierId: null });
    expect(t.body.schedule.some((a: { territoryId: string }) => a.territoryId === otherDistrictId)).toBe(false);

    const g = await call(getTerritory, "GET", "/supplier/territory", { token: owner.token });
    expect(g.body.schedule).toEqual([{ territoryId: districtId, courierId: alisher.id, weekdays: [1, 4] }]);
  });

  it("страница доставщика: его районы и дни, остальные не меняются", async () => {
    const url = `/supplier/couriers/${bakhtiyor.id}/schedule`;
    const clash = await call(putCourier, "PUT", url, { token: owner.token, params: { id: bakhtiyor.id }, body: { places: [{ territoryId: districtId, weekdays: [1] }] } });
    expect(clash.status).toBe(422);
    const r = await call(putCourier, "PUT", url, { token: owner.token, params: { id: bakhtiyor.id }, body: { places: [{ territoryId: districtId, weekdays: [3] }, { territoryId: otherDistrictId, weekdays: [] }] } });
    expect(r.status).toBe(200);
    const mine = r.body.schedule.filter((a: { courierId: string }) => a.courierId === bakhtiyor.id);
    expect(mine).toEqual(expect.arrayContaining([{ territoryId: districtId, courierId: bakhtiyor.id, weekdays: [3] }, { territoryId: otherDistrictId, courierId: bakhtiyor.id, weekdays: [] }]));
    expect(r.body.schedule).toContainEqual({ territoryId: districtId, courierId: alisher.id, weekdays: [1, 4] });
    expect(r.body.territories.find((x: { territoryId: string }) => x.territoryId === districtId).weekdays).toEqual([1, 3, 4]);
    // Чужой человек
    expect((await call(putCourier, "PUT", `/supplier/couriers/${shopUser.id}/schedule`, { token: owner.token, params: { id: shopUser.id }, body: { places: [] } })).status).toBe(422);
  });
});
