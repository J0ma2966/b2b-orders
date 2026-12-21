// Этап 4: отчёты — обзор с графиком, каждая доставка (когда заказан, когда и кто доставил),
// карточки доставщиков с историей заказов.
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-reports.mjs [ru|uz]
import assert from "node:assert/strict";
import { DESKTOP, PHONE, log, one, setup } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/supplier-stages/4-reports";
const { browser, supplierId, login, shot, go } = await setup(OUT);
const delivered = Number(one(`SELECT count(*) FROM "Order" WHERE "supplierId" = '${supplierId}' AND status IN ('COMPLETED','PARTIALLY_ACCEPTED') AND "courierId" IS NOT NULL`));
assert.ok(delivered > 0, "нужны доставленные заказы");

const phone = await login(PHONE);
await go(phone, "/supplier/reports?period=year");
await phone.getByTestId("sales-chart").waitFor();
assert.equal(await phone.getByTestId("report-tabs").locator("a").count(), 4);
await shot(phone, "01-telefon-obzor", true);

await go(phone, "/supplier/reports?period=year&tab=couriers");
await phone.getByTestId("courier-cards").waitFor();
await shot(phone, "02-telefon-dostavshiki", true);
await phone.getByTestId("courier-history").first().click();
await phone.waitForURL(/courier=/);
await phone.getByTestId("deliveries").waitFor();
const shown = await phone.getByTestId("deliveries").locator("li").count();
assert.ok(shown > 0, "история доставщика");
await phone.getByTestId("all-time").click();
await phone.waitForURL(/all=1/);
await phone.getByTestId("deliveries").waitFor();
const courier = new URL(phone.url()).searchParams.get("courier");
const total = Number(one(`SELECT count(*) FROM "Order" WHERE "supplierId" = '${supplierId}' AND "courierId" = '${courier}' AND status IN ('COMPLETED','PARTIALLY_ACCEPTED','NOT_DELIVERED')`));
assert.equal(await phone.getByTestId("deliveries").locator("li").count(), Math.min(total, 500), "вся история доставщика");
await shot(phone, "03-telefon-istoriya-dostavshika", true);
await phone.context().close();

const desk = await login(DESKTOP);
await go(desk, "/supplier/reports?period=year");
await shot(desk, "04-kompyuter-obzor");
await go(desk, "/supplier/reports?period=year&tab=deliveries");
await desk.getByTestId("deliveries").waitFor();
await shot(desk, "05-kompyuter-dostavki");
await browser.close();
log("этап 4: OK", shown, total);
