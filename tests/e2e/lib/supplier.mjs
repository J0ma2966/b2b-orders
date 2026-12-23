// Общее для e2e-сценариев кабинета поставщика: вход владельцем «Ташкент Продукт Опт», снимки телефона и компьютера
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

export const BASE = process.env.BASE_URL ?? "http://localhost:3000";
export const lang = process.argv[2] ?? "ru";
export const L = (ru, uz) => (lang === "uz" ? uz : ru);
export const log = (...a) => console.log("•", ...a);
const db = process.env.DATABASE_URL.replace(/\?.*$/, "");
export const sql = (q) => execFileSync("psql", [db, "-Atc", q], { encoding: "utf8" }).trim();
export const one = (q) => sql(q).split("\n")[0];
export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
export const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

export async function setup(out) {
  assert.ok(process.env.TEST_PASSWORD, "нужен TEST_PASSWORD от npm run seed:test");
  mkdirSync(out, { recursive: true });
  const supplierId = one(`SELECT id FROM "Supplier" WHERE "displayName" = 'Ташкент Продукт Опт'`);
  const ownerPhone = one(`SELECT phone FROM "User" WHERE "fullName" = 'Рустам Ахмедов'`);
  assert.ok(supplierId && ownerPhone, "нет тестовых данных");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  async function login(opts, phone = ownerPhone) {
    const ctx = await browser.newContext(opts);
    await ctx.addCookies([{ name: "lang", value: lang, url: BASE }]);
    // Окно «Вы точно…?» — сценарий отвечает «Да» сам
    await ctx.addInitScript(() => {
      new MutationObserver(() => document.querySelector("[data-testid=confirm-yes]")?.click()).observe(document, { childList: true, subtree: true });
    });
    const page = await ctx.newPage();
    page.on("dialog", (d) => d.accept());
    await page.goto(`${BASE}/login`);
    await page.locator("[name=phone]").fill(phone);
    await page.locator("[name=password]").fill(process.env.TEST_PASSWORD);
    await page.locator("button[type=submit]").click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
    return page;
  }
  const shot = async (page, name, fullPage = false) => {
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/${name}-${lang}.png`, fullPage });
    log("снимок", name);
  };
  const go = async (page, path) => {
    await page.goto(`${BASE}${path}`);
    await page.waitForLoadState("networkidle").catch(() => {});
  };
  return { browser, supplierId, ownerPhone, login, shot, go };
}
