// Проверка SMS через Eskiz (на сервере, из папки проекта):
//   sudo -u b2b npm run sms:test                     — вход в Eskiz и баланс
//   sudo -u b2b npm run sms:test -- +998901234567    — то же и пробное SMS с кодом на этот номер
//   sudo -u b2b npm run sms:test -- +998901234567 --eskiz-test
//       — пока аккаунт Eskiz в тестовом режиме: отправляет разрешённый тестовый текст «Bu Eskiz dan test»
//
// Берёт ESKIZ_EMAIL, ESKIZ_PASSWORD, ESKIZ_FROM и SMS_TEMPLATE из .env — тот же текст, что уходит
// при входе и регистрации. Пароль и токен на экран не выводятся.
import { randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const ENV = join(ROOT, ".env");
const ok = (s) => console.log(`  ✓ ${s}`);
const warn = (s) => console.log(`  ! ${s}`);
const die = (s) => {
  console.error(`  ✗ ${s}`);
  process.exit(1);
};

if (!existsSync(ENV)) die(`нет файла ${ENV}`);
const env = readFileSync(ENV, "utf8");
const getEnv = (key) => (env.match(new RegExp(`^${key}=["']?([^"'\\r\\n]*)["']?\\s*$`, "m"))?.[1] ?? "").trim();

const API = getEnv("ESKIZ_API") || "https://notify.eskiz.uz/api";
const email = getEnv("ESKIZ_EMAIL");
const password = getEnv("ESKIZ_PASSWORD");
const from = getEnv("ESKIZ_FROM") || "4546";
const template = getEnv("SMS_TEMPLATE");
if (!email || !password) die("в .env не заданы ESKIZ_EMAIL и ESKIZ_PASSWORD");

const args = process.argv.slice(2);
const eskizTestMode = args.includes("--eskiz-test");
const phoneArg = args.filter((a) => !a.startsWith("--")).join("").trim() || null;
let phone = null;
if (phoneArg) {
  const d = phoneArg.replace(/\D/g, "");
  phone = d.length === 9 ? `998${d}` : d;
  if (!/^998\d{9}$/.test(phone)) die(`номер ${phoneArg} не похож на узбекский: нужно +998 и 9 цифр`);
}

const timeout = () => AbortSignal.timeout(15_000);
async function json(res) {
  const text = await res.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 300) };
  }
}

console.log("\nSMS через Eskiz");
const form = new FormData();
form.set("email", email);
form.set("password", password);
const login = await fetch(`${API}/auth/login`, { method: "POST", body: form, signal: timeout() });
const loginData = await json(login);
const token = loginData?.data?.token;
if (!login.ok || !token) die(`вход в Eskiz не удался (${login.status}): ${loginData?.message ?? loginData?.raw ?? ""}. Проверьте почту и пароль (секретный ключ) из кабинета my.eskiz.uz`);
ok(`вход в Eskiz: ${email}`);
const auth = { authorization: `Bearer ${token}` };

const limit = await fetch(`${API}/user/get-limit`, { headers: auth, signal: timeout() }).then(json).catch(() => null);
const balance = limit?.data?.balance;
if (balance !== undefined) ok(`баланс: ${balance}`);
else warn("баланс узнать не удалось (это не мешает отправке)");

ok(`отправитель: ${from}${getEnv("ESKIZ_FROM") ? "" : " (стандартный номер Eskiz)"}`);
if (template.includes("{code}")) ok(`текст: ${template}`);
else warn("SMS_TEMPLATE не задан или без {code} — уйдёт текст по умолчанию, Eskiz его не пропустит без одобренного шаблона");

if (!phone) {
  console.log("\nЧтобы отправить пробное SMS: npm run sms:test -- +998XXXXXXXXX\n");
  process.exit(0);
}

const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
const text = eskizTestMode
  ? "Bu Eskiz dan test"
  : (template.includes("{code}") ? template : "OptoLink tasdiqlash kodi: {code}. Kodni hech kimga bermang.").replace("{code}", code);
const sms = new FormData();
sms.set("mobile_phone", phone);
sms.set("message", text);
sms.set("from", from);
const res = await fetch(`${API}/message/sms/send`, { method: "POST", body: sms, headers: auth, signal: timeout() });
const data = await json(res);
if (!res.ok) {
  die(
    `Eskiz не принял SMS (${res.status}): ${data?.message ?? data?.raw ?? JSON.stringify(data)}\n` +
      "    Частые причины: шаблон ещё не одобрен или текст отличается от одобренного хоть одним символом,\n" +
      "    аккаунт в тестовом режиме (проверьте с --eskiz-test), нулевой баланс.",
  );
}
ok(`SMS принято Eskiz на +${phone}: «${text}»`);
if (eskizTestMode) console.log("\nСвязь с Eskiz работает. Сайт перезапускайте после одобрения своего шаблона — до этого коды не дойдут.\n");
else console.log("\nЕсли SMS пришло — перезапустите сайт: sudo systemctl restart b2b-orders\n");
