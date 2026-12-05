// Отдельный бот программы (OptoLink внутри Telegram + уведомления) одной командой (на сервере, из папки проекта):
//   sudo -u b2b npm run telegram:app -- <токен бота от @BotFather>
//   sudo systemctl restart b2b-orders
//
// Что делает:
//  1. Проверяет токен у Telegram (getMe) и записывает в .env TELEGRAM_APP_BOT_TOKEN, имя бота
//     и секрет вебхука (TELEGRAM_APP_WEBHOOK_SECRET, создаётся один раз).
//  2. Подключает вебхук https://<APP_DOMAIN>/api/telegram/app.
//  3. Задаёт описание и команду /start на русском и узбекском и кнопку меню «OptoLink» (сайт в Telegram).
//  4. Бот входа (если настроен) переводит в режим «только коды»: другое описание, без кнопки меню.
// Только описание и кнопка меню, без вебхука (так делает b2b-update):  npm run telegram:app -- --menu
// Без токена — переподключает вебхук с токеном из .env (например, после смены домена).
// Адрес сайта можно указать явно: npm run telegram:app -- <токен> https://example.uz
// Разослать в бот входа тем, кто подключил его раньше, что уведомления теперь в боте программы
// (один раз, после настройки):  npm run telegram:app -- --announce
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const ENV = join(ROOT, ".env");
const API = process.env.TELEGRAM_API ?? "https://api.telegram.org";
const ok = (s) => console.log(`  ✓ ${s}`);
const die = (s) => {
  console.error(`  ✗ ${s}`);
  process.exit(1);
};

if (!existsSync(ENV)) die(`нет файла ${ENV}`);
let env = readFileSync(ENV, "utf8");
const getEnv = (key) => env.match(new RegExp(`^${key}=["']?([^"'\\r\\n]*)["']?\\s*$`, "m"))?.[1] ?? "";
const setEnv = (key, value) => {
  const line = `${key}="${value}"`;
  const re = new RegExp(`^${key}=.*$`, "m");
  env = re.test(env) ? env.replace(re, line) : `${env.replace(/\n?$/, "\n")}${line}\n`;
};

const args = process.argv.slice(2);
const menuOnly = args.includes("--menu");
const announce = args.includes("--announce");
const token = args.find((a) => /^\d+:[\w-]{30,}$/.test(a)) ?? getEnv("TELEGRAM_APP_BOT_TOKEN");
const urlArg = args.find((a) => /^https:\/\//.test(a));
if (!token && menuOnly) process.exit(0); // бот программы не настроен — нечего обновлять
if (announce) await sendAnnouncement();
if (!token) die("укажите токен бота: npm run telegram:app -- 123456:ABC…  (токен выдаёт @BotFather → /newbot)");
if (token === getEnv("TELEGRAM_LOGIN_BOT_TOKEN")) die("это токен бота для кодов входа. Нужен токен НОВОГО бота из @BotFather");
const domain = getEnv("APP_DOMAIN");
const base = (urlArg ?? (domain ? `https://${domain}` : "")).replace(/\/$/, "");
if (!base) die("не знаю адрес сайта: задайте APP_DOMAIN в .env или укажите https://… вторым аргументом");

async function call(method, payload = {}) {
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => null);
  if (!data?.ok) die(`Telegram ${method}: ${data?.description ?? res.status}`);
  return data.result;
}

console.log("\nБот программы OptoLink");
const me = await call("getMe");
ok(`бот @${me.username}`);

if (!menuOnly) {
  const secret = getEnv("TELEGRAM_APP_WEBHOOK_SECRET") || randomBytes(24).toString("hex");
  setEnv("TELEGRAM_APP_BOT_TOKEN", token);
  setEnv("TELEGRAM_APP_BOT_USERNAME", me.username);
  setEnv("TELEGRAM_APP_WEBHOOK_SECRET", secret);
  writeFileSync(ENV, env);
  ok(".env обновлён");

  await call("setWebhook", {
    url: `${base}/api/telegram/app`,
    secret_token: secret,
    allowed_updates: ["message", "my_chat_member"],
    drop_pending_updates: true,
  });
  ok(`вебхук ${base}/api/telegram/app`);
}

const texts = {
  ru: {
    cmd: "Открыть OptoLink",
    short: "OptoLink: заказы и уведомления прямо в Telegram",
    about: "OptoLink прямо в Telegram: кнопка «OptoLink» открывает платформу, сюда приходят уведомления о заказах, доставках и оплатах. Нажмите «Старт».",
  },
  uz: {
    cmd: "OptoLinkni ochish",
    short: "OptoLink: buyurtmalar va bildirishnomalar toʻgʻridan-toʻgʻri Telegramʼda",
    about: "OptoLink toʻgʻridan-toʻgʻri Telegramʼda: «OptoLink» tugmasi platformani ochadi, bu yerga buyurtmalar, yetkazib berish va toʻlovlar haqidagi bildirishnomalar keladi. «Start» tugmasini bosing.",
  },
};
for (const [lang, t] of Object.entries(texts)) {
  const language_code = lang === "ru" ? undefined : lang;
  const lc = language_code ? { language_code } : {};
  await call("setMyCommands", { commands: [{ command: "start", description: t.cmd }], ...lc });
  await call("setMyShortDescription", { short_description: t.short, ...lc });
  await call("setMyDescription", { description: t.about, ...lc });
}
ok("описание и команда /start (ru, uz)");

await call("setChatMenuButton", { menu_button: { type: "web_app", text: "OptoLink", web_app: { url: `${base}/` } } });
ok(`кнопка меню «OptoLink» → ${base}/`);

// Бот входа: теперь только коды (описание без уведомлений, кнопку меню убираем)
if (getEnv("TELEGRAM_LOGIN_BOT_TOKEN")) {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts", "telegram-login.mjs"), "--menu"], { stdio: "inherit", env: { ...process.env } });
  if (r.status !== 0) console.error("  ! бот входа не обновился — повторите: npm run telegram:login -- --menu");
}
if (menuOnly) process.exit(0);
console.log(`\nГотово. Перезапустите сайт, чтобы он прочитал .env:  sudo systemctl restart b2b-orders\nБот: https://t.me/${me.username}\n`);

// Разовая рассылка через бот входа: «уведомления теперь в @бот_программы». Только тем, у кого
// подключён бот входа, а бот программы ещё нет. Пауза между сообщениями — лимиты Telegram.
async function sendAnnouncement() {
  const loginToken = getEnv("TELEGRAM_LOGIN_BOT_TOKEN");
  const appBot = getEnv("TELEGRAM_APP_BOT_USERNAME");
  const dbUrl = process.env.DATABASE_URL || getEnv("DATABASE_URL");
  if (!loginToken || !appBot) die("сначала настройте оба бота: npm run telegram:login и npm run telegram:app -- <токен>");
  if (!dbUrl) die("нет DATABASE_URL в .env");
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();
  const { rows } = await client.query(
    `SELECT "telegramChatId" AS chat, locale FROM "User"
     WHERE "telegramChatId" IS NOT NULL AND "telegramAppChatId" IS NULL AND status = 'ACTIVE' AND "telegramNotify" = true`,
  );
  await client.end();
  const text = {
    ru: `Уведомления о заказах и оплатах теперь приходят в наш бот @${appBot}, там же открывается OptoLink. Откройте его и нажмите «Старт» — номер подключится сам. Здесь остаются только коды для входа.`,
    uz: `Buyurtmalar va toʻlovlar haqidagi bildirishnomalar endi @${appBot} botimizga keladi, OptoLink ham oʻsha yerda ochiladi. Uni oching va «Start» tugmasini bosing — raqam oʻzi ulanadi. Bu yerda faqat kirish kodlari qoladi.`,
  };
  const btn = { ru: "📦 Перейти в бот OptoLink", uz: "📦 OptoLink botiga oʻtish" };
  let sentOk = 0;
  for (const r of rows) {
    const lang = r.locale === "uz" ? "uz" : "ru";
    const res = await fetch(`${API}/bot${loginToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: r.chat, text: text[lang], reply_markup: { inline_keyboard: [[{ text: btn[lang], url: `https://t.me/${appBot}` }]] } }),
    }).catch(() => null);
    if ((await res?.json().catch(() => null))?.ok) sentOk++;
    await new Promise((d) => setTimeout(d, 60));
  }
  ok(`сообщение о новом боте: отправлено ${sentOk} из ${rows.length}`);
  process.exit(0);
}
