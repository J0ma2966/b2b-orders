// Этап 3: склад — один список товаров с остатком «12 кор. + 5 шт.», сумма склада, «Приход» одним списком,
// карточка товара с одной кнопкой «Сохранить».
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-stock.mjs [ru|uz]
import assert from "node:assert/strict";
import { DESKTOP, L, PHONE, log, one, setup } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/supplier-stages/3-stock";
const { browser, supplierId, login, shot, go } = await setup(OUT);
// Товар со штуками в основе (для «кор. + шт.» берём тот, у которого есть коробка, если есть)
const base = one(`SELECT u.id FROM "ProductUnit" u JOIN "Product" p ON p.id = u."productId"
  WHERE p."supplierId" = '${supplierId}' AND p."archivedAt" IS NULL AND u."baseUnitId" IS NULL
  ORDER BY EXISTS (SELECT 1 FROM "ProductUnit" l WHERE l."baseUnitId" = u.id) DESC, p.name LIMIT 1`);
const productId = one(`SELECT "productId" FROM "ProductUnit" WHERE id = '${base}'`);
const productName = one(`SELECT name FROM "Product" WHERE id = '${productId}'`);
const before = Number(one(`SELECT "physicalQty" FROM "ProductUnit" WHERE id = '${base}'`));
const ratio = Number(one(`SELECT COALESCE(MAX("baseQty"), 0) FROM "ProductUnit" WHERE "baseUnitId" = '${base}'`));

const phone = await login(PHONE);
await go(phone, "/supplier/catalog");
await phone.getByTestId("stock-summary").waitFor();
assert.match(await phone.getByTestId("stock-value").innerText(), /\d/);
assert.ok((await phone.getByTestId("stock-pill").count()) > 0, "остаток в строке товара");
await shot(phone, "01-telefon-tovary");
await go(phone, "/supplier/catalog?stock=empty");
await shot(phone, "02-telefon-zakonchilis");

// Старый адрес «Остатки» ведёт в общий список
await go(phone, "/supplier/stock");
assert.equal(new URL(phone.url()).pathname, "/supplier/catalog");

// Приход: коробки + штуки в одной строке, одна кнопка
await go(phone, `/supplier/income?q=${encodeURIComponent(productName)}`);
const row = phone.getByTestId("income-row").first();
if (ratio > 0) await row.locator(`[name=box_${base}]`).fill("2");
await row.locator(`[name=qty_${base}]`).fill("5");
await phone.locator("[name=reason]").fill("Накладная 77");
await shot(phone, "03-telefon-prihod");
await phone.getByTestId("income-save").click();
await phone.getByText(L("Приход сохранён, позиций: 1", "Kirim saqlandi, pozitsiyalar: 1")).waitFor();
const after = Number(one(`SELECT "physicalQty" FROM "ProductUnit" WHERE id = '${base}'`));
assert.equal(after - before, ratio > 0 ? 2 * ratio + 5 : 5, "приход в штуках");
await phone.getByTestId("income-recent").waitFor();
await shot(phone, "04-telefon-prihod-sohranen", true);
log("приход:", before, "→", after);

// Карточка товара: одна кнопка «Сохранить» для описания и цен
await go(phone, `/supplier/catalog/${productId}`);
assert.equal(await phone.getByTestId("product-save").count(), 1);
const price = phone.locator("[name=existingPrice]").first();
const oldPrice = await price.inputValue();
await phone.getByTestId("more-fields").locator("summary").click();
await phone.locator("[name=brand]").fill("Проверка");
await phone.getByTestId("product-save").click();
await phone.getByText(L("Товар сохранён", "Mahsulot saqlandi")).waitFor();
assert.equal(one(`SELECT brand FROM "Product" WHERE id = '${productId}'`), "Проверка");
assert.equal(await phone.locator("[name=existingPrice]").first().inputValue(), oldPrice);
await shot(phone, "05-telefon-kartochka", true);
await phone.context().close();

const desk = await login(DESKTOP);
await go(desk, "/supplier/catalog");
await shot(desk, "06-kompyuter-tovary");
await go(desk, "/supplier/income");
await shot(desk, "07-kompyuter-prihod");
await go(desk, `/supplier/catalog/${productId}`);
await shot(desk, "08-kompyuter-kartochka");
await browser.close();
log("этап 3: OK");
