// Главная по наброску: выручка, 3 карточки, «Сделать сейчас», плитки группами (каждая — прямо на экран
// с одной целью), значки дел на плитках, «Настроить плитки».
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-home.mjs [ru|uz]
import assert from "node:assert/strict";
import { DESKTOP, PHONE, log, setup, sql } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/supplier-stages/5-home";
const { browser, supplierId, login, shot, go } = await setup(OUT);
sql(`UPDATE "SupplierMember" SET "hiddenTiles" = '{}' WHERE "supplierId" = '${supplierId}'`);

const phone = await login(PHONE);
await go(phone, "/supplier");
await phone.getByTestId("home-tiles").waitFor();
const groups = await phone.getByTestId("home-tiles").locator("[data-group]").evaluateAll((els) => els.map((e) => e.dataset.group));
assert.deepEqual(groups, ["orders", "stock", "money", "people", "company"]);
assert.ok((await phone.getByTestId("tile-badge").count()) > 0, "значки на плитках");
assert.equal(await phone.getByTestId("home-kpi").locator("a").count(), 3, "3 карточки под выручкой");
// Плитка ведёт прямо на экран с одной целью: «Новые заказы» — без ряда кнопок заказов
await phone.locator('[data-testid=tile][data-href="/supplier/orders?status=new"]').click();
await phone.waitForURL(/status=new/);
assert.equal(await phone.getByTestId("order-buckets").count(), 0, "без ряда кнопок");
assert.equal(await phone.getByTestId("back-button").count(), 1, "«Назад»");
await phone.getByTestId("back-button").click();
await phone.waitForURL((u) => u.pathname === "/supplier");
// «Принять оплату»: магазин → сумма и одна кнопка
await go(phone, "/supplier/pay");
await phone.getByTestId("pick-shop").first().click();
await phone.getByTestId("pay-form").waitFor();
await shot(phone, "05-telefon-prinyat-oplatu");
await go(phone, "/supplier");
await phone.getByTestId("home-tiles").waitFor();
await shot(phone, "01-telefon-glavnaya");
await shot(phone, "02-telefon-glavnaya-polnostyu", true);

// Убираем плитку «Комиссия платформы» — её нет на главной, в меню осталась
await phone.getByTestId("tiles-edit").click();
await phone.getByTestId("tiles-editor").waitFor();
await phone.locator('input[value="/supplier/commission"]').uncheck();
await shot(phone, "03-telefon-nastroit-plitki", true);
await phone.getByTestId("tiles-save").click();
await phone.waitForURL((u) => u.pathname === "/supplier" && !u.search);
await phone.getByTestId("home-tiles").waitFor();
assert.equal(await phone.locator('[data-testid=tile][data-href="/supplier/commission"]').count(), 0);
assert.equal(await phone.locator('[data-testid=tile][data-href="/supplier/shops"]').count(), 1);
sql(`UPDATE "SupplierMember" SET "hiddenTiles" = '{}' WHERE "supplierId" = '${supplierId}'`);
await phone.context().close();

const desk = await login(DESKTOP);
await go(desk, "/supplier");
await shot(desk, "04-kompyuter-glavnaya", true);
await browser.close();
log("главная: OK");
