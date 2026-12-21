// Этап 1: заказы поставщика — 6 кнопок с цифрами («Проблемы» первой), цвета статусов,
// «В пути» по доставщикам, карточка заказа с одной кнопкой следующего шага и «Ещё действия».
// DATABASE_URL=… TEST_PASSWORD=… CHROMIUM_PATH=/opt/pw-browsers/chromium node tests/e2e/supplier-orders.mjs [ru|uz]
import assert from "node:assert/strict";
import { DESKTOP, L, PHONE, lang, log, one, setup } from "./lib/supplier.mjs";

const OUT = process.env.E2E_OUT ?? "/tmp/supplier-stages/1-orders";
const { browser, supplierId, login, shot, go } = await setup(OUT);
const placed = one(`SELECT id FROM "Order" WHERE "supplierId" = '${supplierId}' AND status = 'PLACED' ORDER BY "placedAt" LIMIT 1`);
const problem = one(`SELECT id FROM "Order" WHERE "supplierId" = '${supplierId}' AND status = 'DELIVERY_PROBLEM' LIMIT 1`);

const phone = await login(PHONE);
await go(phone, "/supplier/orders");
const buckets = phone.getByTestId("order-buckets").locator("a");
assert.equal(await buckets.count(), 6);
assert.equal(await buckets.first().getAttribute("data-bucket"), "problems", "«Проблемы» первой");
// Без выбора открыта первая непустая кнопка — тут «Проблемы»
assert.equal(await phone.locator("[data-testid=order-buckets] a[aria-current=page]").getAttribute("data-bucket"), "problems");
await shot(phone, "01-telefon-zakazy-problemy");
await go(phone, "/supplier/orders?status=transit");
assert.ok((await phone.getByTestId("courier-group").count()) >= 1, "«В пути» разбито по доставщикам");
await shot(phone, "02-telefon-zakazy-v-puti");

// Карточка нового заказа: одна главная кнопка, «Отклонить» спрятано под «Ещё действия»
await go(phone, `/supplier/orders/${placed}`);
const next = phone.getByTestId("next-step");
await next.getByTestId("order-steps").waitFor();
assert.equal(await next.getByTestId("order-accept").count(), 1);
assert.equal(await next.getByText(L("Отклонить", "Rad etish")).count(), 0, "«Отклонить» не рядом с главной кнопкой");
await shot(phone, "03-telefon-zakaz-novyy");
await phone.getByTestId("more-actions").locator("summary").click();
await phone.getByTestId("more-actions").getByText(L("Отклонить", "Rad etish")).first().waitFor();
await phone.getByTestId("more-actions").scrollIntoViewIfNeeded();
await shot(phone, "04-telefon-zakaz-eshche");
// Шаг вперёд: «Принять заказ» → «Начать сборку»
await phone.getByTestId("next-step").scrollIntoViewIfNeeded();
await next.getByTestId("order-accept").click();
await next.getByTestId("order-assemble").waitFor({ timeout: 15000 });
assert.equal(one(`SELECT status FROM "Order" WHERE id = '${placed}'`), "ACCEPTED");
await shot(phone, "05-telefon-zakaz-prinyat");
await go(phone, `/supplier/orders/${problem}`);
await shot(phone, "06-telefon-zakaz-problema");
await phone.context().close();

const desk = await login(DESKTOP);
await go(desk, "/supplier/orders?status=work");
await shot(desk, "07-kompyuter-zakazy-sborka");
await go(desk, `/supplier/orders/${placed}`);
await shot(desk, "08-kompyuter-zakaz");
await browser.close();
log("готово:", OUT, lang);
