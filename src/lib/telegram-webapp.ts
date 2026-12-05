// Сайт внутри Telegram (Mini App), сторона браузера.
// Telegram открывает страницу с #tgWebAppData=…&tgWebAppPlatform=… в адресе; после переходов по
// сайту этой метки нет, поэтому признак запоминаем на время вкладки (sessionStorage).

const KEY = "tg-webapp";
const INIT_KEY = "tg-webapp-init";

type TgWindow = Window & {
  TelegramWebviewProxy?: { postEvent: (type: string, data: string) => void };
  external?: { notify?: (data: string) => void };
};

export function isTelegramWebApp() {
  if (typeof window === "undefined") return false;
  const w = window as TgWindow;
  try {
    if (sessionStorage.getItem(KEY) === "1") return true;
  } catch {}
  const hash = window.location.hash;
  const found = !!w.TelegramWebviewProxy || /[#&]tgWebApp(Data|Platform|Version)=/.test(hash);
  if (!found) return false;
  try {
    sessionStorage.setItem(KEY, "1");
    // Подписанные Telegram данные (кто открыл): по ним бот присылает файлы в чат этому человеку
    const init = new URLSearchParams(hash.replace(/^#/, "")).get("tgWebAppData");
    if (init) sessionStorage.setItem(INIT_KEY, init);
  } catch {}
  // Убираем служебные данные Telegram из адреса: они не нужны сайту и не должны попасть в
  // скопированную ссылку
  if (/tgWebApp/.test(hash)) history.replaceState(history.state, "", window.location.pathname + window.location.search);
  return true;
}

// Событие для Telegram: мобильные приложения и Telegram Desktop
export function telegramPostEvent(type: string, data: Record<string, unknown> = {}) {
  const w = window as TgWindow;
  try {
    if (w.TelegramWebviewProxy) w.TelegramWebviewProxy.postEvent(type, JSON.stringify(data));
    else if (typeof w.external?.notify === "function") w.external.notify(JSON.stringify({ eventType: type, eventData: data }));
  } catch {}
}

// initData из адреса при открытии (строка query, подписанная токеном бота); "" — нет
export function telegramInitData() {
  try {
    return sessionStorage.getItem(INIT_KEY) ?? "";
  } catch {
    return "";
  }
}
