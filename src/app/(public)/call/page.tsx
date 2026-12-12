"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Phone } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { formatPhone } from "@/lib/phone";

// Звонок из сайта внутри Telegram: встроенное окно Telegram не открывает ссылки tel:, поэтому
// кнопка «Позвонить» открывает эту страницу в обычном браузере телефона, а он уже набирает номер.
export default function CallPage() {
  const t = useT();
  const raw = useSearchParams().get("to") ?? "";
  // Только номер телефона: цифры и «+» в начале, без чужих ссылок
  const phone = /^\+?\d{7,15}$/.test(raw) ? raw : null;

  useEffect(() => {
    if (phone) window.location.href = `tel:${phone}`;
  }, [phone]);

  if (!phone) return <p>{t("Номер телефона не указан")}</p>;
  return (
    <div className="flex flex-col items-center gap-4 py-6 text-center">
      <p className="text-gray-500">{t("Позвонить")}</p>
      <p className="font-display text-3xl font-bold tabular-nums">{formatPhone(phone)}</p>
      <a href={`tel:${phone}`} className="inline-flex min-h-14 items-center gap-2 rounded-2xl bg-green-600 px-8 text-lg font-bold text-white" data-testid="call-link">
        <Phone className="size-6" aria-hidden />
        {t("Позвонить")}
      </a>
    </div>
  );
}
