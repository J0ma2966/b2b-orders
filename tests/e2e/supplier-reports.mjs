// Отчёты — отдельные экраны с плиток: «Продажи» (график), «По доставщикам» (карточки и история
// заказов доставщика: когда заказан, когда и кто доставил), «По магазинам», «По товарам».
// Без вкладок и рядов кнопок: период Сегодня/Эта неделя/Этот месяц/Этот год, свой период — отдельной кнопкой.
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-reports.mjs [ru|uz]
import assert from "node:assert/strict";
import { DESKTOP, PHONE, log, one, setup } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/supplier-stages/4-reports";
const { browser, supplierId, login, shot, go } = await setup(OUT);
const delivered = Number(one(`SELECT count(*) FROM "Order" WHERE "supplierId" = '${supplierId}' AND status IN ('COMPLETED','PARTIALLY_ACCEPTED') AND "courierId" IS NOT NULL`));
assert.ok(delivered > 0, "нужны доставленные заказы");

// За последний год: свой период
const day = (d) => d.toISOString().slice(0, 10);
const YEAR = `period=custom&from=${day(new Date(Date.now() - 365 * 864e5))}&to=${day(new Date())}`;
const phone = await login(PHONE);
const ru = (process.argv[2] ?? "ru") !== "uz";
// «Скачать Excel» внизу отчёта: файл с понятным именем за тот же период
async function excel(page, ruName, uzName) {
  const href = await page.getByTestId("export-bar").locator("a").getAttribute("href");
  const res = await page.request.get(new URL(href, page.url()).href);
  assert.equal(res.status(), 200, "файл скачивается");
  const star = /filename\*=UTF-8''([^;]+)/.exec(res.headers()["content-disposition"] ?? "");
  const name = star ? decodeURIComponent(star[1]) : "";
  assert.ok(name.startsWith(`${ru ? ruName : uzName}_`) && name.endsWith(".xlsx"), `имя файла: ${name}`);
  log("Excel:", name);
}
await go(phone, `/supplier/reports?${YEAR}`);
await phone.getByTestId("sales-chart").waitFor();
assert.equal(await phone.getByTestId("report-tabs").count(), 0, "без вкладок");
assert.equal(await phone.getByTestId("report-period").locator("a").count(), 4, "Сегодня / Неделя / Месяц / Год");
await shot(phone, "01-telefon-obzor", true);
await excel(phone, "Продажи", "Sotuvlar");
// «Этот год» — график по месяцам, в таблице месяцы словами
await phone.getByTestId("report-period").locator("a").nth(3).click();
await phone.waitForURL(/period=year/);
await phone.getByTestId("sales-chart").waitFor();
assert.equal(await phone.getByTestId("sales-chart").locator("[role=img] > div").count(), 12, "12 месяцев");
await excel(phone, "Продажи", "Sotuvlar");

await go(phone, `/supplier/reports/shops?${YEAR}`);
assert.ok((await phone.getByTestId("shops-report").locator("li").count()) > 0, "отчёт по магазинам");
await shot(phone, "02a-telefon-magaziny", true);
await excel(phone, "Покупки магазинов", "Doʻkonlar xaridi");
await go(phone, `/supplier/reports/products?${YEAR}`);
assert.ok((await phone.getByTestId("products-report").locator("li").count()) > 0, "отчёт по товарам");
await shot(phone, "02b-telefon-tovary", true);
await excel(phone, "Продажи товаров", "Mahsulotlar savdosi");

await go(phone, `/supplier/reports/couriers?${YEAR}`);
await phone.getByTestId("courier-cards").waitFor();
await shot(phone, "02-telefon-dostavshiki", true);
await excel(phone, "Доставщики", "Kuryerlar");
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
await go(desk, `/supplier/reports?${YEAR}`);
await shot(desk, "04-kompyuter-prodazhi");
await go(desk, `/supplier/reports/couriers?${YEAR}`);
await desk.getByTestId("courier-cards").waitFor();
await shot(desk, "05-kompyuter-dostavshiki");
await browser.close();
log("отчёты: OK", shown, total);
