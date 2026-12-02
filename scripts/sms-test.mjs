// Проверка SMS (на сервере, из папки проекта):
//   sudo -u b2b npm run sms:test                     — связь с провайдером и баланс
//   sudo -u b2b npm run sms:test -- +998901234567    — то же и пробное SMS с кодом на этот номер
//   … -- +998901234567 --register | --reset           — DevSMS: шаблон регистрации / сброса пароля (по умолчанию — входа)
//   sudo -u b2b npm run sms:test -- +998901234567 --eskiz-test
//       — пока аккаунт Eskiz в тестовом режиме: отправляет разрешённый тестовый текст «Bu Eskiz dan test»
//
// Провайдер — как у сайта: SMS_PROVIDER (devsms | eskiz), пусто — тот, чьи ключи заданы (DevSMS первым).
// DevSMS: DEVSMS_API_TOKEN, DEVSMS_SERVICE_NAME. Eskiz: ESKIZ_EMAIL, ESKIZ_PASSWORD, ESKIZ_FROM, SMS_TEMPLATE.
// Пароли и токены на экран не выводятся.
import { randomInt, randomUUID } from "node:crypto";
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

const args = process.argv.slice(2);
const phoneArg = args.filter((a) => !a.startsWith("--")).join("").trim() || null;
let phone = null;
if (phoneArg) {
  const d = phoneArg.replace(/\D/g, "");
  phone = d.length === 9 ? `998${d}` : d;
  if (!/^998\d{9}$/.test(phone)) die(`номер ${phoneArg} не похож на узбекский: нужно +998 и 9 цифр`);
}
const timeout = () => AbortSignal.timeout(15_000);
const net = (p) => p.catch((e) => die(`нет связи с ${provider === "devsms" ? "DevSMS" : "Eskiz"}: ${e?.cause?.code ?? e?.message ?? e}`));
async function json(res) {
  const text = await res.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 300) };
  }
}

const want = getEnv("SMS_PROVIDER").toLowerCase();
const hasDevsms = !!getEnv("DEVSMS_API_TOKEN");
const hasEskiz = !!(getEnv("ESKIZ_EMAIL") && getEnv("ESKIZ_PASSWORD"));
const provider = want === "devsms" || want === "eskiz" ? want : hasDevsms ? "devsms" : hasEskiz ? "eskiz" : null;
if (!provider) die("SMS не настроено: впишите в .env DEVSMS_API_TOKEN (DevSMS) или ESKIZ_EMAIL и ESKIZ_PASSWORD (Eskiz)");
if (provider === "devsms") await devsms();
else await eskiz();

// ---- DevSMS ----
async function devsms() {
  console.log("\nSMS через DevSMS");
  const token = getEnv("DEVSMS_API_TOKEN");
  if (!token) die("SMS_PROVIDER=devsms, но DEVSMS_API_TOKEN не задан");
  const API = (getEnv("DEVSMS_API") || "https://devsms.uz/api/v1").replace(/\/+$/, "");
  const name = getEnv("DEVSMS_SERVICE_NAME") || "OptoLink";
  const headers = { accept: "application/json", authorization: `Bearer ${token}` };

  const bal = await net(fetch(`${API}/balance`, { headers, signal: timeout() }));
  const balData = await json(bal);
  if (bal.status === 401) die("DevSMS не принял токен. Скопируйте ключ заново: devsms.uz → API-ключи");
  if (!bal.ok) die(`DevSMS ответил ${bal.status}: ${balData?.message ?? balData?.error ?? balData?.raw ?? ""}`);
  const b = balData?.data ?? {};
  ok(`токен принят, баланс: ${b.balance ?? "?"} ${b.currency ?? "сум"}${b.sms_price ? `, одно SMS: ${b.sms_price}` : ""}`);
  if (Number(b.balance) < 1000) warn("баланса почти нет — пополните в devsms.uz (Click или Payme), иначе SMS не уйдут");
  if (!/^[\p{L}\d .-]{2,50}$/u.test(name)) die(`DEVSMS_SERVICE_NAME «${name}»: 2–50 символов, только буквы, цифры, пробел, точка и дефис`);
  ok(`название в SMS: ${name}`);

  if (!phone) {
    console.log("\nЧтобы отправить пробное SMS: npm run sms:test -- +998XXXXXXXXX\n");
    process.exit(0);
  }
  const type = args.includes("--register") ? 3 : args.includes("--reset") ? 2 : 4;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const res = await net(fetch(`${API}/sms`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json", "idempotency-key": randomUUID() },
    body: JSON.stringify({ phone, otp: { template_type: type, service_name: name, code } }),
    signal: timeout(),
  }));
  const data = await json(res);
  if (!res.ok || data?.success === false) {
    const c = data?.error_code ?? "";
    die(
      `DevSMS не принял SMS (${res.status} ${c}): ${data?.message ?? data?.error ?? data?.raw ?? ""}\n` +
        (c === "moderation_rejected" ? "    Название не пропустили: поменяйте DEVSMS_SERVICE_NAME (без чужих брендов, банков и госорганов).\n" : "") +
        (res.status === 402 || c === "insufficient_balance" ? "    На балансе нет денег: пополните в devsms.uz.\n" : ""),
    );
  }
  const sms = data?.data ?? {};
  ok(`SMS принято DevSMS на +${phone}, код ${code} (статус: ${sms.status ?? "?"}${sms.total_cost ? `, стоимость ${sms.total_cost}` : ""})`);
  if (sms.message) ok(`текст: ${sms.message}`);
  console.log("\nЕсли SMS пришло — перезапустите сайт: sudo systemctl restart b2b-orders\n");
}

// ---- Eskiz ----
async function eskiz() {
  const API = getEnv("ESKIZ_API") || "https://notify.eskiz.uz/api";
  const email = getEnv("ESKIZ_EMAIL");
  const password = getEnv("ESKIZ_PASSWORD");
  const from = getEnv("ESKIZ_FROM") || "4546";
  const template = getEnv("SMS_TEMPLATE");
  if (!email || !password) die("в .env не заданы ESKIZ_EMAIL и ESKIZ_PASSWORD");

  const eskizTestMode = args.includes("--eskiz-test");

  console.log("\nSMS через Eskiz");
  const form = new FormData();
  form.set("email", email);
  form.set("password", password);
  const login = await net(fetch(`${API}/auth/login`, { method: "POST", body: form, signal: timeout() }));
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
}
