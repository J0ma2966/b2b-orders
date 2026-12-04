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
  // Номер ещё не подключён (или не зарегистрирован): сайт всё равно открывается, вход — внутри
  openGuest: "Откройте OptoLink кнопкой ниже — сайт откроется прямо в Telegram. Там можно войти или зарегистрироваться.",
  menuButton: "OptoLink",
} as const;
