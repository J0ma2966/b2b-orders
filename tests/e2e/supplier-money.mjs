// Этап 2: магазины и деньги — фильтры по долгу одной строкой, экран «Деньги», касса доставщиков по дням,
// акт сверки и «Напомнить о долге» в карточке магазина.
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-money.mjs [ru|uz]
import assert from "node:assert/strict";
import { DESKTOP, L, PHONE, log, one, setup, sql } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/supplier-stages/2-money";
const { browser, supplierId, login, shot, go } = await setup(OUT);
const debtor = one(`SELECT "shopId" FROM "ShopAccount" WHERE "supplierId" = '${supplierId}' AND balance > 0 ORDER BY balance DESC LIMIT 1`);
assert.ok(debtor, "нужен магазин с долгом");
// Напоминание — не чаще раза в сутки: убираем прошлое, чтобы сценарий повторялся
sql(`DELETE FROM "Notification" WHERE type = 'debt.reminder'`);

const phone = await login(PHONE);
await go(phone, "/supplier/money");
for (const id of ["money-owed", "money-overdue", "money-couriers", "money-received"]) await phone.getByTestId(id).waitFor();
assert.ok((await phone.getByTestId("debtors").locator("li").count()) > 0, "список должников");
await go(phone, "/supplier/shops?status=debt");
await phone.waitForURL(/\/supplier\/money\?tab=debt/);
await phone.getByTestId("go-pay").waitFor();
await shot(phone, "01-telefon-dengi");
await shot(phone, "01b-telefon-dengi-polnostyu", true);

await go(phone, "/supplier/shops");
assert.equal(await phone.getByTestId("shop-filters").locator("a").count(), 6, "6 фильтров без повторов");
await shot(phone, "02-telefon-magaziny");

await go(phone, `/supplier/shops/${debtor}`);
await phone.getByTestId("remind-debt").click();
await phone.getByText(L("Напоминание отправлено магазину", "Eslatma doʻkonga yuborildi")).waitFor();
assert.equal(one(`SELECT count(*) FROM "Notification" WHERE type = 'debt.reminder'`) !== "0", true);
await phone.getByTestId("remind-debt").click();
await phone.getByText(L("Сегодня уже напоминали", "Bugun allaqachon eslatilgan")).waitFor();
await shot(phone, "03-telefon-magazin-napomnit");

await go(phone, "/supplier/cash");
assert.ok((await phone.getByTestId("courier-cash").count()) > 0, "доставщики в кассе");
await shot(phone, "04-telefon-kassa", true);
await phone.getByTestId("courier-cash").first().click();
await phone.getByTestId("cash-days").waitFor();
await shot(phone, "04-telefon-kassa-po-dnyam", true);
// Акт сверки на телефоне: итог словами, операции по дням, «Должен на …» = долг магазина
await go(phone, `/supplier/act/${debtor}?period=custom&from=2026-01-01&to=${new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)}`);
await phone.getByTestId("act-total").waitFor();
const actClosing = (await phone.getByTestId("act-closing").locator("b").innerText()).replace(/\D/g, "");
const actBalance = one(`SELECT round(balance)::text FROM "ShopAccount" WHERE "shopId" = '${debtor}' AND "supplierId" = '${supplierId}'`);
assert.equal(actClosing, actBalance, "итог акта = долг магазина");
assert.ok((await phone.getByTestId("act-ops").locator("li").count()) > 0, "операции по дням");
const actXlsx = await phone.request.get(new URL(await phone.getByTestId("export-bar").locator("a").getAttribute("href"), phone.url()).href);
assert.equal(actXlsx.status(), 200, "Excel акта скачивается");
assert.match(decodeURIComponent(actXlsx.headers()["content-disposition"] ?? ""), /\.xlsx/);
await shot(phone, "04b-telefon-akt-sverki", true);
await phone.context().close();
// Тот же акт глазами магазина: «Вы должны на …» = тот же долг
const shopPhone = one(`SELECT u.phone FROM "ShopMember" m JOIN "User" u ON u.id = m."userId" WHERE m."shopId" = '${debtor}' AND m.role = 'OWNER' LIMIT 1`);
const shopPage = await login(PHONE, shopPhone);
await go(shopPage, `/shop/act/${supplierId}?period=custom&from=2026-01-01&to=${new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)}`);
await shopPage.getByTestId("act-total").waitFor();
assert.equal((await shopPage.getByTestId("act-closing").locator("b").innerText()).replace(/\D/g, ""), actBalance, "акт у магазина = акт у поставщика");
await shot(shopPage, "04c-telefon-akt-u-magazina", true);
await shopPage.context().close();

const desk = await login(DESKTOP);
await go(desk, "/supplier/money");
await shot(desk, "05-kompyuter-dengi");
await go(desk, `/documents/supplier/reconciliation/${debtor}?from=2026-11-01`);
await desk.getByTestId("recon-closing").waitFor();
const closing = (await desk.getByTestId("recon-closing").locator("td").last().innerText()).replace(/\D/g, "");
const balance = one(`SELECT round(balance)::text FROM "ShopAccount" WHERE "shopId" = '${debtor}' AND "supplierId" = '${supplierId}'`);
assert.equal(closing, balance, "сальдо акта = долг магазина");
await shot(desk, "06-kompyuter-akt-sverki", true);
await go(desk, "/supplier/cash");
await shot(desk, "07-kompyuter-kassa");
await browser.close();
log("готово:", OUT);
