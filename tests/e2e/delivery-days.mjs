// Дни доставки: поставщик делит районы между доставщиками и отмечает дни (шаги 2–3),
// магазин видит «Дни доставки», доставщик — «Моё расписание». Снимки экрана — в E2E_OUT.
// Запуск на работающем сервере с тестовыми данными (npm run seed:test, TEST_PASSWORD):
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/delivery-days.mjs [ru|uz]
// Поставщику «Ташкент Продукт Опт» нужны районы Ташкента (шаг 1) — скрипт отмечает их сам.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.E2E_OUT ?? "/tmp/delivery-days";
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
const user = (name) => one(`SELECT id || '|' || phone FROM "User" WHERE "fullName" = '${name}'`).split("|");
const [, ownerPhone] = user("Рустам Ахмедов");
const [sherzod, sherzodPhone] = user("Шерзод Турсунов");
const [otabek] = user("Отабек Мирзаев");
const district = (name) => one(`SELECT id FROM "Territory" WHERE name = '${name}' AND "parentId" = (SELECT id FROM "Territory" WHERE name = 'г. Ташкент')`);
const D = {
  chil: district("Чиланзарский район"),
  yunus: district("Юнусабадский район"),
  mirzo: district("Мирзо-Улугбекский район"),
  shaykh: district("Шайхантахурский район"),
  sergeli: district("Сергелийский район"),
  yakka: district("Яккасарайский район"),
  almaz: district("Алмазарский район"),
  yash: district("Яшнабадский район"),
};
assert.ok(supplierId && sherzod && otabek && D.chil, "нет тестовых данных");

// Шаг 1 (районы вместо всего города) — прямо в базе, чтобы не кликать по дереву территорий
sql(`DELETE FROM "SupplierTerritory" WHERE "supplierId" = '${supplierId}' AND "territoryId" = (SELECT id FROM "Territory" WHERE name = 'г. Ташкент')`);
for (const id of Object.values(D))
  sql(`INSERT INTO "SupplierTerritory" ("supplierId", "territoryId") VALUES ('${supplierId}', '${id}') ON CONFLICT DO NOTHING`);
sql(`DELETE FROM "DeliveryAssignment" WHERE "supplierId" = '${supplierId}' AND "territoryId" IN (${Object.values(D).map((x) => `'${x}'`).join(",")})`);
sql(`UPDATE "SupplierTerritory" SET "deliveryWeekdays" = '{}', "courierId" = NULL WHERE "supplierId" = '${supplierId}' AND "territoryId" IN (${Object.values(D).map((x) => `'${x}'`).join(",")})`);
sql(`UPDATE "Supplier" SET "orderCutoffHour" = 17 WHERE id = '${supplierId}'`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
async function open(phone, home, mobile = true) {
  const ctx = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1360, height: 2400 }, deviceScaleFactor: 1 },
  );
  // Окно «Вы точно…?» (своё, не window.confirm) — сценарий отвечает «Да» сам
  await ctx.addInitScript(() => {
    new MutationObserver(() => document.querySelector("[data-testid=confirm-yes]")?.click()).observe(document, { childList: true, subtree: true });
  });
  await ctx.addCookies([{ name: "lang", value: lang, url: BASE }]);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator("[name=phone]").fill(phone);
  await page.locator("[name=password]").fill(PASSWORD);
  await page.locator("button[type=submit]").click();
  await page.waitForURL((u) => u.pathname.startsWith(home), { timeout: 20000 });
  return page;
}
// Страницы появляются с анимацией — ждём её окончания
const shot = async (page, name, fullPage = true) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}-${lang}.png`, fullPage });
};

// ── Поставщик, шаг 2: Шерзод — север и центр, Отабек — юг и восток ──
const sup = await open(ownerPhone, "/supplier", false);
await sup.goto(`${BASE}/supplier/territory/couriers`);
const toggle = async (place, name) => sup.locator(`li[data-place="${place}"] label`, { hasText: name }).click();
for (const p of [D.chil, D.yunus, D.mirzo, D.shaykh]) await toggle(p, "Шерзод Турсунов");
for (const p of [D.sergeli, D.yakka, D.almaz, D.yash, D.chil]) await toggle(p, "Отабек Мирзаев");
await shot(sup, "1-postavshchik-shag2-rayony", false);
await sup.getByRole("button", { name: L("Сохранить и дальше →", "Saqlash va davom etish →") }).click();
await sup.waitForURL((u) => u.pathname === "/supplier/territory/days", { timeout: 20000 });
log("шаг 2 сохранён");

// ── Шаг 3: дни. Чиланзар — Пн/Чт у Шерзода, Сб у Отабека ──
const WD = L(["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"], ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"]);
const days = async (place, courier, list) => {
  const row = sup.locator(`li[data-place="${place}"][data-courier="${courier}"]`);
  for (const d of list) await row.getByRole("button", { name: WD[d - 1], exact: true }).click();
};
await days(D.chil, sherzod, [1, 4]);
await days(D.yunus, sherzod, [2, 5]);
await days(D.mirzo, sherzod, [3, 6]);
await days(D.shaykh, sherzod, [1, 4]);
await days(D.chil, otabek, [6]);
await days(D.sergeli, otabek, [2, 5]);
await days(D.yakka, otabek, [1, 4]);
await days(D.almaz, otabek, [3, 6]);
await days(D.yash, otabek, [2, 5]);
// День, занятый другим доставщиком района, нажать нельзя
assert.ok(await sup.locator(`li[data-place="${D.chil}"][data-courier="${otabek}"]`).getByRole("button", { name: WD[0], exact: true }).isDisabled());
await shot(sup, "2-postavshchik-shag3-dni", false);
await sup.getByRole("button", { name: L("Сохранить расписание", "Jadvalni saqlash") }).click();
await sup.getByText(L("Расписание сохранено", "Jadval saqlandi")).waitFor({ timeout: 20000 });
const chil = one(`SELECT "deliveryWeekdays"::text FROM "SupplierTerritory" WHERE "supplierId" = '${supplierId}' AND "territoryId" = '${D.chil}'`);
assert.equal(chil, "{1,4,6}");
log("шаг 3 сохранён, Чиланзар:", chil);
await sup.goto(`${BASE}/supplier/territory`);
await shot(sup, "3-postavshchik-shag1-svodka", false);
// Второй вход: «Сотрудники и доставщики» → районы и дни одного доставщика
await sup.goto(`${BASE}/supplier/team`);
await shot(sup, "3a-postavshchik-sotrudniki", false);
const memberId = one(`SELECT id FROM "SupplierMember" WHERE "supplierId" = '${supplierId}' AND "userId" = '${sherzod}'`);
await sup.goto(`${BASE}/supplier/team/${memberId}`);
await sup.locator(`li[data-place="${D.yunus}"]`).getByRole("button", { name: WD[2], exact: true }).click();
await sup.getByRole("button", { name: L("Сохранить", "Saqlash"), exact: true }).click();
await sup.getByText(L("Расписание сохранено", "Jadval saqlandi")).waitFor({ timeout: 20000 });
assert.equal(one(`SELECT weekdays::text FROM "DeliveryAssignment" WHERE "supplierId" = '${supplierId}' AND "territoryId" = '${D.yunus}' AND "courierId" = '${sherzod}'`), "{2,3,5}");
await shot(sup, "3b-postavshchik-dostavshchik-rayony-dni", false);
await sup.context().close();

// Поставщик с телефона: шаг 3
const supM = await open(ownerPhone, "/supplier");
await supM.goto(`${BASE}/supplier/territory/days`);
await shot(supM, "4-postavshchik-telefon-dni");
await supM.context().close();

// ── Магазин «Oila» в Чиланзаре ──
const shopPhone = one(`SELECT u.phone FROM "User" u JOIN "ShopMember" m ON m."userId" = u.id JOIN "Shop" s ON s.id = m."shopId" WHERE s.name = 'Магазин «Oila»' AND m.role = 'OWNER'`);
const shop = await open(shopPhone, "/shop");
await shop.goto(`${BASE}/shop/delivery-days`);
await shot(shop, "5-magazin-dni-dostavki");
await shop.goto(`${BASE}/shop/suppliers`);
await shot(shop, "6-magazin-postavshchiki", false);
await shop.goto(`${BASE}/shop`);
await shop.locator("text=" + L("Вам доставляют", "Sizga yetkazadi")).first().scrollIntoViewIfNeeded().catch(() => {});
await shot(shop, "7-magazin-glavnaya", false);
// Уведомление об изменении дней
const note = one(`SELECT title || ' / ' || body FROM "Notification" WHERE type = 'schedule.changed' AND "userId" = (SELECT id FROM "User" WHERE phone = '${shopPhone}') ORDER BY "createdAt" DESC`);
log("уведомление магазину:", note || "нет (у магазина нет счёта у поставщика)");
// Корзина и оформление
await shop.goto(`${BASE}/shop/suppliers/${supplierId}`);
await shop.locator(`button[aria-label^="${L("Добавить в корзину", "Savatga qoʻshish")}"]`).first().click();
await shop.waitForTimeout(1500);
await shop.goto(`${BASE}/shop/cart`);
await shot(shop, "8-magazin-korzina", false);
await shop.goto(`${BASE}/shop/cart/${supplierId}`);
await shop.locator("[data-testid=checkout-delivery-days]").scrollIntoViewIfNeeded();
await shot(shop, "9-magazin-oformlenie", false);
await shop.context().close();

// ── Доставщик Шерзод ──
const cour = await open(sherzodPhone, "/courier");
await cour.goto(`${BASE}/courier/schedule`);
await shot(cour, "10-dostavshchik-raspisanie");
await cour.goto(`${BASE}/courier`);
await shot(cour, "11-dostavshchik-glavnaya", false);
await cour.context().close();

await browser.close();
log("готово:", OUT);
