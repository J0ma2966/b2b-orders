// Сайт внутри Telegram (Mini App) и уведомления в бот входа. Чистые функции — без базы и сети.

// Адрес сайта для кнопок «Открыть» в боте. На сервере APP_DOMAIN записывают install.sh и
// b2b-set-domain; APP_URL — явный адрес (например, для проверки на другом домене).
export function appBaseUrl(env: Record<string, string | undefined> = process.env): string | null {
  const url = env.APP_URL?.trim().replace(/\/+$/, "");
  if (url && /^https:\/\/[^/\s]+$/.test(url)) return url;
  const domain = env.APP_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return domain && /^[a-z0-9.-]+(:\d+)?$/i.test(domain) ? `https://${domain}` : null;
}

// Кнопка web_app открывает только https-адрес. Ссылка уведомления — путь на нашем сайте;
// всё остальное (чужой адрес, «//хост») заменяем страницей уведомлений.
export function webAppUrl(base: string, link: string | null | undefined) {
  const path = link && link.startsWith("/") && !link.startsWith("//") && !link.includes("\\") ? link : "/notifications";
  return `${base}${path}`;
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Текст сообщения (parse_mode HTML): заголовок жирным, ниже подробности
export function notificationText(title: string, body?: string | null) {
  const head = `<b>${escapeHtml(title.trim())}</b>`;
  const rest = body?.trim();
  // Предел Telegram — 4096 символов; уведомления короткие, но обрезаем на всякий случай
  return (rest ? `${head}\n${escapeHtml(rest)}` : head).slice(0, 4000);
}

export function openButton(text: string, url: string) {
  return { inline_keyboard: [[{ text, web_app: { url } }]] };
}

// Тексты (ключи — русские строки, перевод — src/lib/i18n/uz.ts)
export const APP_TEXT = {
  openButton: "📦 Открыть OptoLink",
  openOrder: "Открыть",
  openHint: "Откройте OptoLink кнопкой ниже — сайт откроется прямо в Telegram. Сюда же будут приходить уведомления о заказах и оплатах.",
  menuButton: "OptoLink",
} as const;

// ---- Отдельный бот программы (TELEGRAM_APP_BOT_TOKEN) ----
// Если он настроен, сайт внутри Telegram и уведомления живут в нём, а бот входа шлёт только коды.

export function appBotLink(username: string) {
  return `https://t.me/${username.replace(/^@/, "")}`;
}

// Кнопка-ссылка на другой бот (не web_app: из бота входа ведём в бот программы)
export function urlButton(text: string, url: string) {
  return { inline_keyboard: [[{ text, url }]] };
}

// Чат остановил бота: Telegram отвечает 403 (bot was blocked / user is deactivated) или 400 chat not found
export function chatIsGone(message: string) {
  return /\b403\b|blocked|deactivated|chat not found|kicked/i.test(message);
}

export function isAppBotStopped(update: { my_chat_member?: { chat?: { id?: number | string; type?: string }; new_chat_member?: { status?: string } } }) {
  const m = update?.my_chat_member;
  const id = m?.chat?.id;
  if (!m || id === undefined || id === null || m.chat?.type !== "private") return null;
  const status = m.new_chat_member?.status;
  return status === "kicked" || status === "left" ? String(id) : null;
}

export const APP_BOT_TEXT = {
  welcome: "Это бот платформы OptoLink: здесь открывается OptoLink и приходят уведомления о заказах и оплатах. Нажмите кнопку «Поделиться номером» ниже, чтобы подключить свой номер.",
  askContact: "Чтобы получать уведомления, нажмите кнопку «Поделиться номером» ниже.",
  linked: "Готово: уведомления для номера {phone} будут приходить сюда. Кнопка «OptoLink» слева от поля ввода открывает платформу.",
  notifyOff: "Уведомления в Telegram выключены в профиле. Включить: «Профиль» → «Уведомления в Telegram».",
  // Бот входа, когда есть бот программы: уведомления и сайт — там
  moved: "Уведомления о заказах и сама платформа OptoLink — в нашем боте @{bot}. Откройте его и нажмите «Старт». Здесь будут приходить только коды для входа.",
  goToApp: "📦 Перейти в бот OptoLink",
} as const;
