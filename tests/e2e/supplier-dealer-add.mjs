// Режим «через дилеров»: новый дилер добавляется прямо в «Сотрудниках» (роль «Дилер» + наценка)
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-dealer-add.mjs [ru|uz]
import assert from "node:assert/strict";
import { L, PHONE, log, one, setup, sql } from "./lib/supplier.mjs";
sql(`UPDATE "Supplier" SET "salesMode" = 'DEALERS' WHERE id = (SELECT id FROM "Supplier" WHERE "displayName" = 'Ташкент Продукт Опт')`);
const { browser, supplierId, login, shot, go } = await setup(process.env.E2E_OUT ?? "/tmp/supplier-stages/dealer-add");
const p = await login({ ...PHONE, viewport: { width: 360, height: 800 } });
await go(p, "/supplier/dealers");
await p.getByTestId("new-dealer").click();
await p.waitForURL(/add=dealer/);
assert.equal(await p.getByTestId("member-role").inputValue(), "DEALER");
await shot(p, "forma", true);
const phone = "+99800" + String(Date.now()).slice(-7);
await p.getByTestId("add-member").locator("[name=fullName]").fill("Тест Дилер");
await p.getByTestId("add-member").locator("[name=phone]").fill(phone);
await p.getByTestId("add-member").locator("[name=markup]").fill("12");
await p.locator("button[type=submit]").filter({ hasText: L("Добавить дилера", "Diler qoʻshish") }).click();
await p.getByText(L("Временный пароль", "Vaqtinchalik parol"), { exact: false }).first().waitFor();
const uid = one(`SELECT id FROM "User" WHERE phone='${phone}'`);
assert.equal(one(`SELECT role FROM "SupplierMember" WHERE "userId"='${uid}' AND "supplierId"='${supplierId}'`), "COURIER");
assert.equal(one(`SELECT "markupPercent"::int FROM "Dealer" WHERE "userId"='${uid}'`), "12");
await go(p, "/supplier/dealers");
await shot(p, "dilery", true);
await browser.close();
log("ok");
