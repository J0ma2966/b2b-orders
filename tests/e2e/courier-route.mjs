// Кратчайший маршрут: у доставщика — карта пути, км и время, «Построить кратчайший путь»
// сокращает путь после ручного порядка; у поставщика на карте «Доставки» — путь каждого доставщика.
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/courier-route.mjs [ru|uz]
import assert from "node:assert/strict";
import { L, PHONE, log, one, setup, sql } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/supplier-stages/route";
const { browser, supplierId, login, shot, go } = await setup(OUT);
// Доставщик, у которого больше всего точек на сегодня
const courierId = one(`SELECT "courierId" FROM "Order" WHERE "supplierId" = '${supplierId}' AND "courierId" IS NOT NULL AND status IN ('ASSIGNED','IN_TRANSIT') AND "deliveryLat" IS NOT NULL AND ("deliveryDate" IS NULL OR "deliveryDate" <= now()) GROUP BY "courierId" ORDER BY count(*) DESC LIMIT 1`);
assert.ok(courierId, "нужен доставщик с доставками");
const courierPhone = one(`SELECT phone FROM "User" WHERE id = '${courierId}'`);
// Ручной порядок «назад»: назначенные точки в обратном порядке номеров
const ids = sql(`SELECT id FROM "Order" WHERE "courierId" = '${courierId}' AND status = 'ASSIGNED' AND "deliveryLat" IS NOT NULL ORDER BY number DESC`).split("\n").filter(Boolean);
ids.forEach((id, k) => sql(`UPDATE "Order" SET "routeOrder" = ${k + 1} WHERE id = '${id}'`));

const page = await login(PHONE, courierPhone);
await go(page, "/courier");
await page.getByTestId("route-plan").waitFor();
const km = async () => Number((await page.getByTestId("route-km").innerText()).replace(/[^\d,]/g, "").replace(",", "."));
const before = await km();
assert.ok(before > 0, "длина пути в км");
await shot(page, "01-dostavshik-marshrut", true);
if (await page.getByTestId("route-shortest").count()) {
  await page.getByTestId("route-shortest").click();
  await page.getByTestId("route-saved").waitFor();
  const after = await km();
  assert.ok(after < before, `путь стал короче: ${before} → ${after}`);
  assert.equal(one(`SELECT count(*) FROM "Order" WHERE "courierId" = '${courierId}' AND status = 'ASSIGNED' AND "routeOrder" IS NOT NULL`), "0", "ручной порядок сброшен");
  log("путь", before, "→", after, "км");
  await shot(page, "02-dostavshik-korotkiy-put");
} else {
  await page.getByTestId("route-is-shortest").waitFor();
  log("порядок уже самый короткий");
}
await page.getByText(L("Порядок точек — самый короткий путь", "Nuqtalar tartibi — eng qisqa yoʻl")).or(page.getByTestId("route-saved")).first().waitFor();

const owner = await login(PHONE);
await go(owner, "/supplier/map?show=delivery");
assert.ok((await owner.getByTestId("map-courier").count()) > 0, "карточки доставщиков с путём");
assert.match(await owner.getByTestId("map-courier-km").first().innerText(), /km|км/);
await owner.locator(".map-num").first().waitFor();
await shot(owner, "03-postavshik-puti", true);
await browser.close();
log("маршрут: всё прошло");
