// Этап 6, пилот: дилеры завода — выбор «чей долг магазина», дилер с наценкой, его магазины, цены и деньги.
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-dealers.mjs [ru|uz]
import assert from "node:assert/strict";
import { DESKTOP, L, PHONE, log, one, setup, sql } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/supplier-stages/6-dealers";
const { browser, supplierId, login, shot, go } = await setup(OUT);
const mode = one(`SELECT COALESCE("salesMode"::text, '') FROM "Supplier" WHERE id = '${supplierId}'`);
sql(`UPDATE "Supplier" SET "salesMode" = 'DEALERS', "dealerDebt" = NULL WHERE id = '${supplierId}'`);
sql(`DELETE FROM "Dealer" WHERE "supplierId" = '${supplierId}'`);
// Доставщик с доставленными заказами — будущий дилер
const courier = one(`SELECT "courierId" FROM "Order" WHERE "supplierId" = '${supplierId}' AND status IN ('COMPLETED','PARTIALLY_ACCEPTED') AND "courierId" IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC LIMIT 1`);
assert.ok(courier, "нужен доставщик с доставленными заказами");

const phone = await login(PHONE);
await go(phone, "/supplier/dealers");
await phone.getByTestId("debt-owner").waitFor();
await phone.getByTestId("add-dealer").locator("select[name=userId]").selectOption(courier);
await phone.getByTestId("add-dealer").locator("[name=markup]").fill("12");
await phone.getByTestId("add-dealer-save").click();
await phone.getByTestId("dealer-card").first().waitFor();
assert.equal(one(`SELECT "markupPercent"::int FROM "Dealer" WHERE "userId" = '${courier}'`), "12");
const owesText = async () => (await phone.getByTestId("dealer-money").first().locator("div > div:last-child").nth(2).innerText()).replace(/\D/g, "");
const owesFactory = await owesText();
await shot(phone, "01-telefon-dilery", true);

// «Долг магазина — дилеру»: дилер должен за весь взятый товар
await phone.locator('[data-owner="DEALER"] input').check();
await phone.getByTestId("debt-owner-save").click();
await phone.getByText(L("Сохранено", "Saqlandi")).waitFor();
assert.equal(one(`SELECT "dealerDebt" FROM "Supplier" WHERE id = '${supplierId}'`), "DEALER");
await phone.reload();
await phone.getByTestId("dealer-card").first().waitFor();
const owesDealer = await owesText();
const taken = (await phone.getByTestId("dealer-money").first().locator("div > div:last-child").nth(0).innerText()).replace(/\D/g, "");
const returned = (await phone.getByTestId("dealer-money").first().locator("div > div:last-child").nth(1).innerText()).replace(/\D/g, "");
assert.equal(Number(owesDealer), Math.max(0, Number(taken) - Number(returned)), "должен = взял − сдал");
log("должен: долг заводу", owesFactory, "→ долг дилеру", owesDealer);
await shot(phone, "02-telefon-dolg-dileru");

await phone.getByTestId("dealer-card").first().click();
await phone.getByTestId("dealer-prices").waitFor();
await phone.getByTestId("dealer-shops").waitFor();
await shot(phone, "03-telefon-diler", true);
await phone.context().close();

const desk = await login(DESKTOP);
await go(desk, "/supplier/dealers");
await shot(desk, "04-kompyuter-dilery", true);
await desk.getByTestId("dealer-card").first().click();
await desk.getByTestId("dealer-prices").waitFor();
await shot(desk, "05-kompyuter-diler", true);
await browser.close();
// Пилотный дилер остаётся для снимков; режим продаж — как был
if (process.env.KEEP_DEALERS !== "1") {
  sql(`DELETE FROM "Dealer" WHERE "supplierId" = '${supplierId}'`);
  sql(`UPDATE "Supplier" SET "salesMode" = ${mode ? `'${mode}'` : "NULL"}, "dealerDebt" = NULL WHERE id = '${supplierId}'`);
}
log("этап 6: OK");
