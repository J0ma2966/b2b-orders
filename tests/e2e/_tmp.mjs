import { setup, PHONE } from "./lib/supplier.mjs";
const { browser, login, shot, go } = await setup("/tmp/tiles/png2");
const tall = await login({ ...PHONE, viewport: { width: 390, height: 2050 } });
await go(tall, "/supplier"); await shot(tall, "1-glavnaya");
const page = await login(PHONE);
for (const [p, n] of [["/supplier/orders?status=today","2-dostavki"],["/supplier/orders?status=problems","3-otvety"],["/supplier/catalog?stock=all","4-ostatki"],["/supplier/reports","5-otchety"],["/supplier/team?only=couriers","6-dostavshiki"]]) { await go(page, p); await shot(page, n, n === "5-otchety"); }
await browser.close();
