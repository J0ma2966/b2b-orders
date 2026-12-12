import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import "@fontsource-variable/onest";
import "@fontsource-variable/unbounded";
import "@fontsource-variable/commissioner";
import "./globals.css";
import { SwRegister } from "@/components/sw-register";
import { TelegramWebApp } from "@/components/telegram-webapp";
import { NativeBridge } from "@/components/native/native-bridge";
import { NativePushSync } from "@/components/native/native-push-sync";
import { getAuth } from "@/lib/auth/current";
import { nativePushConfigured } from "@/lib/native-push";
import { ToastHost } from "@/components/ui/toast";
import { ConfirmHost } from "@/components/ui/confirm-dialog";
import { SeenTracker } from "@/components/shell/seen-tracker";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale, getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const name = "OptoLink";
  return {
    title: { default: name, template: `%s · ${name}` },
    description: t("B2B-платформа заказов между поставщиками и магазинами"),
    applicationName: name,
    appleWebApp: { capable: true, title: name, statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  themeColor: "#5b3fd6",
  width: "device-width",
  initialScale: 1,
};

// Язык читается из cookie, поэтому всё содержимое страницы рендерится по запросу
async function LocaleRoot({ children }: { children: ReactNode }) {
  return (
    <I18nProvider locale={await getLocale()}>
      {children}
      {/* Окно «Вы точно хотите…?» (askConfirm): внутри выбора языка, чтобы кнопки «Да/Нет» были переведены */}
      <ConfirmHost />
    </I18nProvider>
  );
}

// Мобильное приложение: обновить токен push для вошедшего пользователя
async function NativeSession() {
  const auth = await getAuth();
  if (!auth || auth.isImpersonating || !auth.realUser.pushEnabled) return null;
  return <NativePushSync config={nativePushConfigured} />;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: в приложении Android (Capacitor, SystemBars) до загрузки React
    // на <html> ставятся переменные --safe-area-inset-*; это ожидаемо, не ошибка разметки.
    // Действует только на атрибуты самого <html>, не на содержимое страницы.
    <html lang="ru" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-sans">
        <Suspense>
          <LocaleRoot>{children}</LocaleRoot>
        </Suspense>
        <SwRegister />
        {/* Suspense: компонент читает адрес страницы (usePathname) */}
        <Suspense>
          <TelegramWebApp />
        </Suspense>
        <NativeBridge />
        <ToastHost />
        <Suspense>
          <SeenTracker />
        </Suspense>
        <Suspense>
          <NativeSession />
        </Suspense>
      </body>
    </html>
  );
}
