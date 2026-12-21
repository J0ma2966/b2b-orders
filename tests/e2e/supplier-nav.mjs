// Этап 0 кабинета поставщика: 5 групп меню (телефон и компьютер), «Где я», большая «Назад»,
// вопрос «Как вы продаёте?» при регистрации и в профиле, скрытие ненужных разделов.
// Запуск на работающем сервере с тестовыми данными (npm run seed:test, TEST_PASSWORD):
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-nav.mjs [ru|uz]
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.E2E_OUT ?? "/tmp/supplier-nav";
const PASSWORD = process.env.TEST_PASSWORD;
const lang = process.argv[2] ?? "ru";
const db = process.env.DATABASE_URL.replace(/\?.*$/, "");
const sql = (q) => execFileSync("psql", [db, "-Atc", q], { encoding: "utf8" }).trim();
const one = (q) => sql(q).split("\n")[0];
const log = (...a) => console.log("•", ...a);
const L = (ru, uz) => (lang === "uz" ? uz : ru);
mkdirSync(OUT, { recursive: true });
assert.ok(PASSWORD, "нужен TEST_PASSWORD от npm run seed:test");

const supplierId = one(`SELECT id FROM "Supplier" WHERE "displayName" = 'Ташкент Продукт Опт'`);
const ownerPhone = one(`SELECT phone FROM "User" WHERE "fullName" = 'Рустам Ахмедов'`);
const orderId = one(`SELECT id FROM "Order" WHERE "supplierId" = '${supplierId}' AND status = 'PLACED' ORDER BY "placedAt" DESC LIMIT 1`);
const shopId = one(`SELECT "shopId" FROM "ShopAccount" WHERE "supplierId" = '${supplierId}' ORDER BY balance DESC LIMIT 1`);
assert.ok(supplierId && ownerPhone && orderId && shopId, "нет тестовых данных");
sql(`UPDATE "Supplier" SET "salesMode" = NULL WHERE id = '${supplierId}'`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
async function context(opts) {
  const ctx = await browser.newContext(opts);
  await ctx.addCookies([{ name: "lang", value: lang, url: BASE }]);
  return ctx;
}
async function login(opts) {
  const page = await (await context(opts)).newPage();
  await page.goto(`${BASE}/login`);
  await page.locator("[name=phone]").fill(ownerPhone);
  await page.locator("[name=password]").fill(PASSWORD);
  await page.locator("button[type=submit]").click();
  await page.waitForURL((u) => u.pathname.startsWith("/supplier"), { timeout: 20000 });
  return page;
}
const shot = async (page, name, fullPage = false) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${name}-${lang}.png`, fullPage });
  log("снимок", name);
};
const go = async (page, path) => {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle").catch(() => {});
};

// ---- Телефон ----
const phone = await login(PHONE);
await go(phone, "/supplier");
const tabs = phone.locator("nav a.tab-item");
assert.equal(await tabs.count(), 5, "внизу 5 групп");
assert.deepEqual(await tabs.locator("> span:last-child").allInnerTexts(), [L("Главная", "Bosh sahifa"), L("Заказы", "Buyurtmalar"), L("Склад", "Ombor"), L("Деньги", "Pul"), L("Настройки", "Sozlamalar")]);
assert.equal(await phone.getByTestId("where-am-i").count(), 0, "на главной нет «Назад»");
await phone.getByTestId("sales-mode-ask").waitFor();
await shot(phone, "01-telefon-glavnaya");

// Отвечаем «Через доставщиков» в профиле — «Мои доставки» пропадает из меню
await go(phone, "/supplier/profile#sales-mode");
await phone.locator("[name=salesMode][value=COURIERS]").check({ force: true });
await phone.getByTestId("sales-mode").locator("xpath=..").getByRole("button").click();
await phone.waitForFunction(() => /Сохранено|Saqlandi/.test(document.body.innerText), null, { timeout: 30000 }).catch(async (e) => {
  await phone.screenshot({ path: `${OUT}/debug-save.png` });
  throw e;
});
assert.equal(one(`SELECT "salesMode" FROM "Supplier" WHERE id = '${supplierId}'`), "COURIERS");
await phone.getByTestId("sales-mode").scrollIntoViewIfNeeded();
await shot(phone, "02-telefon-kak-vy-prodaete");

await go(phone, "/supplier/orders");
const where = phone.getByTestId("where-am-i");
assert.equal(await where.getAttribute("data-group"), "orders");
const chips = await phone.getByTestId("group-sections").locator("a").allInnerTexts();
assert.ok(!chips.some((c) => c.includes(L("Мои доставки", "Mening yetkazib"))), "«Мои доставки» скрыты для «Через доставщиков»");
await shot(phone, "03-telefon-zakazy");

await go(phone, `/supplier/orders/${orderId}`);
assert.equal(await phone.getByTestId("back-button").getAttribute("href"), "/supplier/orders");
await shot(phone, "04-telefon-zakaz");
await phone.getByTestId("back-button").click();
await phone.waitForURL((u) => u.pathname === "/supplier/orders");

await go(phone, "/supplier/stock");
assert.equal(await phone.getByTestId("where-am-i").getAttribute("data-group"), "stock");
await shot(phone, "05-telefon-sklad");

await go(phone, `/supplier/shops/${shopId}`);
assert.equal(await phone.getByTestId("where-am-i").getAttribute("data-group"), "money");
await shot(phone, "06-telefon-magazin");

await go(phone, "/supplier/more");
await shot(phone, "07-telefon-nastroyki");
await phone.context().close();

// ---- Компьютер ----
const desk = await login(DESKTOP);
await go(desk, "/supplier");
const groups = desk.getByTestId("group-side-nav").locator("section");
assert.equal(await groups.count(), 5, "слева 5 групп");
await shot(desk, "08-kompyuter-glavnaya");
await go(desk, "/supplier/orders");
await shot(desk, "09-kompyuter-zakazy");
await go(desk, `/supplier/shops/${shopId}`);
await shot(desk, "10-kompyuter-magazin");
await go(desk, "/supplier/catalog");
await shot(desk, "11-kompyuter-tovary");
await desk.context().close();

// ---- Регистрация (без входа) ----
for (const [name, opts] of [["12-telefon-registratsiya", PHONE], ["13-kompyuter-registratsiya", DESKTOP]]) {
  const page = await (await context(opts)).newPage();
  await go(page, "/register/supplier");
  const q = page.getByTestId("sales-mode");
  await q.locator("label").first().click();
  await q.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -90));
  await shot(page, name);
  await page.context().close();
}

await browser.close();
log("готово:", OUT);
