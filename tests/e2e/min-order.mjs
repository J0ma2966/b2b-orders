// Минимальная сумма заказа по районам: поставщик создаёт лимиты «Город» и «Дальние районы»
// и отмечает в них районы; магазин видит минимум своего района и не может оформить меньше.
// Запуск на работающем сервере с тестовыми данными (npm run seed:test, TEST_PASSWORD):
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/min-order.mjs [ru|uz]
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.E2E_OUT ?? "/tmp/min-order";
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
const district = (name) => one(`SELECT id FROM "Territory" WHERE name = '${name}' AND "parentId" = (SELECT id FROM "Territory" WHERE name = 'г. Ташкент')`);
const city = ["Чиланзарский район", "Юнусабадский район", "Мирзо-Улугбекский район", "Шайхантахурский район", "Яккасарайский район", "Яшнабадский район"].map(district);
const far = ["Сергелийский район", "Алмазарский район"].map(district);
const chirchik = one(`SELECT "territoryId" FROM "SupplierTerritory" st JOIN "Territory" t ON t.id = st."territoryId" WHERE st."supplierId" = '${supplierId}' AND t.name = 'Чирчик'`);
assert.ok(supplierId && city.every(Boolean) && far.every(Boolean), "нет тестовых данных");

// Районы Ташкента вместо всего города — прямо в базе; лимиты — заново через сайт
sql(`DELETE FROM "SupplierTerritory" WHERE "supplierId" = '${supplierId}' AND "territoryId" = (SELECT id FROM "Territory" WHERE name = 'г. Ташкент')`);
for (const id of [...city, ...far]) sql(`INSERT INTO "SupplierTerritory" ("supplierId", "territoryId") VALUES ('${supplierId}', '${id}') ON CONFLICT DO NOTHING`);
sql(`DELETE FROM "MinOrderLimit" WHERE "supplierId" = '${supplierId}'`);
sql(`DELETE FROM "Order" WHERE "supplierId" = '${supplierId}' AND status = 'DRAFT'`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
async function open(phone, home, mobile = true) {
  const ctx = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1360, height: 1400 }, deviceScaleFactor: 1 },
  );
  // Окно «Вы точно…?» (своё, не window.confirm) — сценарий отвечает «Да» сам
  await ctx.addInitScript(() => {
    new MutationObserver(() => document.querySelector("[data-testid=confirm-yes]")?.click()).observe(document, { childList: true, subtree: true });
  });
  await ctx.addCookies([{ name: "lang", value: lang, url: BASE }]);
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(`${BASE}/login`);
  await page.locator("[name=phone]").fill(phone);
  await page.locator("[name=password]").fill(PASSWORD);
  await page.locator("button[type=submit]").click();
  await page.waitForURL((u) => u.pathname.startsWith(home), { timeout: 20000 });
  return page;
}
const shot = async (page, name, fullPage = true) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}-${lang}.png`, fullPage });
};
const check = async (page, ids) => {
  for (const id of ids) await page.locator(`input[name="territoryIds[]"][value="${id}"]`).check();
};

// ── Поставщик: первый лимит «Город» — все свободные районы ──
const sup = await open(ownerPhone, "/supplier", false);
await sup.goto(`${BASE}/supplier/territory/min-order`);
await sup.locator("[name=name]").fill(L("Город", "Shahar"));
await sup.locator("[name=amount]").fill("300000");
await sup.getByRole("button", { name: L("Все свободные", "Barcha boʻshlar") }).click();
await shot(sup, "1-postavshchik-novyy-limit", false);
await sup.getByRole("button", { name: L("Создать лимит", "Limit yaratish") }).click();
await sup.locator("article[data-limit]").first().waitFor({ timeout: 20000 });
log("лимит «Город» создан");

// Второй лимит «Дальние районы»: Сергели, Алмазар, Чирчик уходят из «Города»
await sup.getByRole("button", { name: L("Новый лимит", "Yangi limit") }).click();
await sup.locator("[name=name]").fill(L("Дальние районы", "Uzoq tumanlar"));
await sup.locator("[name=amount]").fill("600000");
await check(sup, [...far, chirchik].filter(Boolean));
await shot(sup, "2-postavshchik-dalnie-rayony", false);
await sup.getByRole("button", { name: L("Создать лимит", "Limit yaratish") }).click();
await sup.locator("article[data-limit]").nth(1).waitFor({ timeout: 20000 });
const farLimit = one(`SELECT l.amount::int FROM "SupplierTerritory" st JOIN "MinOrderLimit" l ON l.id = st."minOrderLimitId" WHERE st."supplierId" = '${supplierId}' AND st."territoryId" = '${far[0]}'`);
assert.equal(farLimit, "600000");
const cityLimit = one(`SELECT l.amount::int FROM "SupplierTerritory" st JOIN "MinOrderLimit" l ON l.id = st."minOrderLimitId" WHERE st."supplierId" = '${supplierId}' AND st."territoryId" = '${city[0]}'`);
assert.equal(cityLimit, "300000");
await shot(sup, "3-postavshchik-limity", false);
log("лимиты сохранены: город 300 000, дальние 600 000");
await sup.context().close();

const supM = await open(ownerPhone, "/supplier");
await supM.goto(`${BASE}/supplier/territory/min-order`);
await shot(supM, "4-postavshchik-telefon");
await supM.context().close();

// ── Магазин «Do'stlik» в Сергели (дальний район) ──
const shopPhone = one(`SELECT u.phone FROM "User" u JOIN "ShopMember" m ON m."userId" = u.id JOIN "Shop" s ON s.id = m."shopId" WHERE s.name = 'Магазин «Do''stlik»' AND m.role = 'OWNER'`);
const shop = await open(shopPhone, "/shop");
await shop.goto(`${BASE}/shop/suppliers`);
await shot(shop, "5-magazin-postavshchiki", false);
await shop.goto(`${BASE}/shop/delivery-days`);
await shop.locator("[data-testid=delivery-days-min]").first().scrollIntoViewIfNeeded();
await shot(shop, "6-magazin-dni-dostavki", false);
await shop.goto(`${BASE}/shop/suppliers/${supplierId}`);
await shop.locator(`button[aria-label^="${L("Добавить в корзину", "Savatga qoʻshish")}"]`).first().click();
await shop.waitForTimeout(1500);
await shot(shop, "7-magazin-postavshchik", false);
await shop.goto(`${BASE}/shop/cart/${supplierId}`);
await shop.locator("[data-testid=checkout-min-order]").scrollIntoViewIfNeeded();
assert.ok(await shop.locator("[data-testid=checkout-below-min]").isVisible(), "оформление меньше минимума должно быть закрыто");
await shot(shop, "8-magazin-korzina-menshe-minimuma", false);
await shop.context().close();

await browser.close();
log("готово:", OUT);
