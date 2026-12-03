"use client";

import { useEffect } from "react";
import { isTelegramWebApp, telegramPostEvent } from "@/lib/telegram-webapp";

// Сайт открыт кнопкой бота внутри Telegram (Mini App). Сообщаем Telegram, что страница готова,
// раскрываем окно на всю высоту и выключаем закрытие свайпом вниз: иначе на iPhone прокрутка
// списка вверх у края закрывает окно. Чужой скрипт telegram-web-app.js не подключаем — нужны
// только эти три события.
export function TelegramWebApp() {
  useEffect(() => {
    if (!isTelegramWebApp()) return;
    document.documentElement.dataset.telegram = "1";
    telegramPostEvent("web_app_ready");
    telegramPostEvent("web_app_expand");
    telegramPostEvent("web_app_setup_swipe_behavior", { allow_vertical_swipe: false });
    telegramPostEvent("web_app_setup_closing_behavior", { need_confirmation: false });
  }, []);
  return null;
}
