// Сайт внутри Telegram (Mini App), сторона браузера.
// Telegram открывает страницу с #tgWebAppData=…&tgWebAppPlatform=… в адресе; после переходов по
// сайту этой метки нет, поэтому признак запоминаем на время вкладки (sessionStorage).

const KEY = "tg-webapp";
const INIT_KEY = "tg-webapp-init";
const VERSION_KEY = "tg-webapp-version";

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
    // Версия Bot API клиента Telegram: от неё зависит, какие возможности есть (например, геолокация с 8.0)
    const version = new URLSearchParams(hash.replace(/^#/, "")).get("tgWebAppVersion");
    if (version) sessionStorage.setItem(VERSION_KEY, version);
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

// Клиент Telegram поддерживает Bot API не ниже указанной версии («8.0»)
export function telegramVersionAtLeast(min: string) {
  let v = "";
  try {
    v = sessionStorage.getItem(VERSION_KEY) ?? "";
  } catch {}
  if (!v) return false;
  const a = v.split(".").map(Number);
  const b = min.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return true;
}

// События от Telegram. Мобильные клиенты вызывают window.Telegram.WebView.receiveEvent,
// Telegram Web и Desktop присылают postMessage. Свой приёмник ставим один раз и сохраняем
// чужой, если он уже был.
type Listener = (type: string, data: unknown) => void;
const listeners = new Set<Listener>();
let receiverInstalled = false;

function installReceiver() {
  if (receiverInstalled || typeof window === "undefined") return;
  receiverInstalled = true;
  const emit = (type: string, data: unknown) => listeners.forEach((l) => l(type, data));
  const w = window as unknown as { Telegram?: { WebView?: { receiveEvent?: (t: string, d: unknown) => void } } };
  w.Telegram ??= {};
  w.Telegram.WebView ??= {};
  const prev = w.Telegram.WebView.receiveEvent;
  w.Telegram.WebView.receiveEvent = (type, data) => {
    emit(type, data);
    try {
      prev?.(type, data);
    } catch {}
  };
  window.addEventListener("message", (e) => {
    try {
      const msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      if (msg && typeof msg.eventType === "string") emit(msg.eventType, msg.eventData);
    } catch {}
  });
}

// Отправить событие и дождаться ответа Telegram; null — ответа нет (старый клиент)
export function telegramRequest<T>(type: string, data: Record<string, unknown>, reply: string, timeoutMs: number): Promise<T | null> {
  installReceiver();
  return new Promise((resolve) => {
    const done = (v: T | null) => {
      clearTimeout(timer);
      listeners.delete(listener);
      resolve(v);
    };
    const listener: Listener = (t, d) => {
      if (t === reply) done((d ?? {}) as T);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    listeners.add(listener);
    telegramPostEvent(type, data);
  });
}
