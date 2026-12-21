// Этап 5: главная плитками — разделы группами своего цвета, значки дел на плитках, «Настроить плитки».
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
assert.deepEqual(groups, ["orders", "stock", "money", "settings"]);
assert.ok((await phone.getByTestId("tile-badge").count()) > 0, "значки на плитках");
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
log("этап 5: OK");
