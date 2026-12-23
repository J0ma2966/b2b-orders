// Одна и та же цифра — одинаково на всех экранах поставщика: главная (шапка, 3 карточки, «Сделать сейчас»,
// значки плиток) против экранов, куда они ведут (отчёт за сегодня, заказы, деньги, касса, товары).
// Проверяется во всех трёх ответах на «Как вы продаёте?» и в неудобных случаях: владелец сам взял наличные,
// доставщик выключен, а деньги у него остались, заказ сегодня с корректировкой, товар закончился.
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/numbers-match.mjs [ru|uz]
import assert from "node:assert/strict";
import { L, PHONE, log, one, setup, sql } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/numbers-match";
const { browser, supplierId, ownerPhone, login, go } = await setup(OUT);
const ownerId = one(`SELECT id FROM "User" WHERE phone = '${ownerPhone}'`);
const was = one(`SELECT coalesce("salesMode"::text, '') FROM "Supplier" WHERE id = '${supplierId}'`);

// ── Неудобные случаи ──
// Заказ, полученный сегодня, с корректировкой (−1 000): выручка на главной и в отчёте должна учитывать её одинаково
const fixed = one(`SELECT id FROM "Order" WHERE "supplierId" = '${supplierId}' AND status IN ('COMPLETED','PARTIALLY_ACCEPTED') AND total > 5000 ORDER BY number LIMIT 1`);
assert.ok(fixed, "нужен полученный заказ");
sql(`UPDATE "Order" SET "completedAt" = now(), "correctionTotal" = -1000 WHERE id = '${fixed}'`);
// Владелец сам отвёз заказ и взял наличные — это не «деньги у доставщиков»
const ownCash = one(`SELECT id FROM "Order" WHERE "supplierId" = '${supplierId}' AND status = 'COMPLETED' AND id <> '${fixed}' ORDER BY number LIMIT 1`);
sql(`UPDATE "Order" SET "courierId" = '${ownerId}', "receivedMethod" = 'CASH', "receivedAmount" = 777000 WHERE id = '${ownCash}'`);
// Выключенный доставщик, у которого остались несданные наличные
const fired = one(`SELECT "userId" FROM "SupplierMember" WHERE "supplierId" = '${supplierId}' AND role = 'COURIER' ORDER BY "createdAt" LIMIT 1`);
const firedOrder = one(`SELECT id FROM "Order" WHERE "supplierId" = '${supplierId}' AND status = 'COMPLETED' AND id NOT IN ('${fixed}', '${ownCash}') ORDER BY number LIMIT 1`);
sql(`UPDATE "Order" SET "courierId" = '${fired}', "receivedMethod" = 'CASH', "receivedAmount" = 333000 WHERE id = '${firedOrder}'`);
sql(`UPDATE "SupplierMember" SET "isActive" = false WHERE "supplierId" = '${supplierId}' AND "userId" = '${fired}'`);
// Товар закончился (с порогом) и товар заканчивается
const units = sql(`SELECT u.id FROM "ProductUnit" u JOIN "Product" p ON p.id = u."productId" WHERE p."supplierId" = '${supplierId}' AND p."archivedAt" IS NULL AND u."baseUnitId" IS NULL AND u."isActive" AND u."reservedQty" = 0 ORDER BY p.name LIMIT 2`).split("\n");
sql(`UPDATE "ProductUnit" SET "physicalQty" = 0, "lowStockThreshold" = 5 WHERE id = '${units[0]}'`);
sql(`UPDATE "ProductUnit" SET "physicalQty" = 3, "lowStockThreshold" = 10 WHERE id = '${units[1]}'`);

const digits = (s) => Number((s ?? "").replace(/[^\d-]/g, "")) || 0;
const short = (v) => {
  const f = (n) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(n);
  if (Math.abs(v) >= 1_000_000) return `${f(v / 1_000_000)} ${L("млн", "mln")}`;
  if (Math.abs(v) >= 1_000) return `${f(v / 1_000)} ${L("тыс.", "ming")}`;
  return f(v);
};
const norm = (s) => s.replace(/\s+/g, " ").trim();
const problems = [];
const same = (what, a, b) => {
  if (String(a) === String(b)) log("сходится:", what, a);
  else {
    problems.push(`${what}: ${a} ≠ ${b}`);
    console.log("✗ НЕ СХОДИТСЯ:", what, a, "≠", b);
  }
};

const page = await login(PHONE);
for (const mode of ["COURIERS", "SELF", "DEALERS"]) {
  sql(`UPDATE "Supplier" SET "salesMode" = '${mode}' WHERE id = '${supplierId}'`);
  log(`── режим ${mode}`);
  await go(page, "/supplier");
  const kpi = page.getByTestId("home-kpi").locator("a");
  const kpiValue = async (href) => norm(await kpi.filter({ has: page.locator(`xpath=self::*[@href="${href}"]`) }).locator("div").nth(1).innerText());
  // Сумма в шапке «набегает» анимацией — ждём, пока перестанет меняться
  let revenue = -1;
  for (let i = 0; i < 20; i++) {
    const v = digits(await page.getByTestId("revenue-today").innerText());
    if (v === revenue) break;
    revenue = v;
    await page.waitForTimeout(800);
  }
  const kpiNew = await kpiValue("/supplier/orders?status=new");
  const kpiDebt = await kpiValue("/supplier/money?tab=debt");
  const kpiThird = mode === "SELF" ? await kpiValue("/supplier/orders?status=work") : await kpiValue("/supplier/cash");
  const badge = async (href) => {
    const tile = page.locator(`[data-testid=tile][data-href="${href}"]`);
    if ((await tile.count()) === 0) return null;
    const b = tile.getByTestId("tile-badge");
    return (await b.count()) ? digits(await b.innerText()) : 0;
  };
  const todoCount = async (href) => {
    const row = page.getByTestId("todo").locator(`a[href="${href}"]`);
    return (await row.count()) ? digits(await row.locator("b").innerText()) : 0;
  };
  const badges = { work: await badge("/supplier/orders?status=work"), stock: await badge("/supplier/catalog"), problems: await badge("/supplier/orders?status=problems"), newOrders: await badge("/supplier/orders?status=new") };
  const todoStock = await todoCount("/supplier/catalog?stock=need");

  await go(page, "/supplier/reports?period=day");
  const reportSales = digits(await page.getByTestId("report-overview").locator(".text-3xl").first().innerText());
  same(`${mode}: выручка сегодня (главная / отчёт «Сегодня»)`, revenue, reportSales);

  await go(page, "/supplier/orders");
  const bucket = async (k) => digits(await page.locator(`[data-bucket=${k}] span`).first().innerText());
  same(`${mode}: новые заказы (карточка / заказы)`, kpiNew, await bucket("new"));
  same(`${mode}: новые заказы (значок плитки / заказы)`, badges.newOrders, await bucket("new"));
  same(`${mode}: собираются (значок плитки / заказы)`, badges.work, await bucket("work"));
  same(`${mode}: ответы магазинов (значок / заказы)`, badges.problems, await bucket("problems"));
  if (mode === "SELF") same(`${mode}: «В сборке» (карточка / заказы)`, kpiThird, await bucket("work"));

  await go(page, "/supplier/money?tab=debt");
  const owed = digits(await page.getByTestId("money-owed").locator("span").nth(2).innerText());
  same(`${mode}: долг магазинов (карточка / «Деньги»)`, kpiDebt, short(owed));
  const moneyCash = page.getByTestId("money-couriers");
  if (mode === "SELF") same(`${mode}: строки «Наличные у доставщиков» нет`, await moneyCash.count(), 0);
  else {
    const moneyCouriers = digits(await moneyCash.locator("span").nth(2).innerText());
    await go(page, "/supplier/cash");
    const cashTotal = digits(await page.getByTestId("cash-total").locator(".text-3xl").innerText());
    same(`${mode}: у доставщиков («Деньги» / «Касса»)`, moneyCouriers, cashTotal);
    same(`${mode}: у доставщиков (карточка главной / «Касса»)`, kpiThird, short(cashTotal));
    const firedCard = page.getByTestId("courier-cash").filter({ hasText: L("Больше не работает у вас", "Endi sizda ishlamaydi") });
    same(`${mode}: выключенный доставщик с деньгами виден в кассе`, await firedCard.count(), 1);
    await firedCard.click();
    await page.getByTestId("cash-onhand").waitFor();
    same(`${mode}: у выключенного доставщика можно принять деньги`, digits(await page.getByTestId("cash-onhand").locator(".text-3xl").innerText()) >= 333000, true);
  }

  await go(page, "/supplier/catalog");
  const low = digits(await page.locator("[data-stock=low] span").nth(1).innerText());
  const empty = digits(await page.locator("[data-stock=empty] span").nth(1).innerText());
  same(`${mode}: «Товары» значок / каталог (заканчиваются + закончились)`, badges.stock, low + empty);
  same(`${mode}: «Товары на исходе» в «Сделать сейчас» / каталог`, todoStock, low + empty);
  await go(page, "/supplier/catalog?stock=need");
  same(`${mode}: список «Товары на исходе» / каталог`, digits(await page.locator("h1 + div.text-sm").first().innerText()), low + empty);
}

sql(`UPDATE "Supplier" SET "salesMode" = ${was ? `'${was}'` : "NULL"} WHERE id = '${supplierId}'`);
sql(`UPDATE "SupplierMember" SET "isActive" = true WHERE "supplierId" = '${supplierId}' AND "userId" = '${fired}'`);
await browser.close();
if (problems.length) {
  console.log(`\nНе сходится: ${problems.length}\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("\nВсе цифры сходятся");
