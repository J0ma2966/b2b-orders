import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { getLocale, getT } from "@/lib/i18n/server";
import { legalInfo } from "@/lib/legal";
import { PRIVACY } from "@/lib/privacy-text";
import { SupportLink } from "@/components/support-link";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Политика конфиденциальности") };
}

// Политика конфиденциальности сайта и мобильных приложений (обязательна для App Store и Google Play).
// Перечень данных должен совпадать с анкетами «App Privacy» и «Data safety» — см. docs/mobile.md.
// Текст — в src/lib/privacy-text.ts (его же отдаёт мобильное API).
export default async function PrivacyPage() {
  const locale = await getLocale();
  const L = legalInfo();
  const doc = PRIVACY[locale === "uz" ? "uz" : "ru"];
  const contact = (
    <>
      <SupportLink topic="privacy" />
      {L.phone && <>, {L.phone}</>}
    </>
  );
  // {updated}, {operator}, {contact} и [[ссылка на удаление аккаунта]]
  const render = (text: string): ReactNode[] =>
    text.split(/(\{updated\}|\{operator\}|\{contact\}|\[\[[^\]]+\]\])/).map((part, i) => {
      if (part === "{updated}") return L.updated;
      if (part === "{operator}") return L.operator;
      if (part === "{contact}") return <span key={i}>{contact}</span>;
      if (part.startsWith("[[")) return <Link key={i} href="/account-deletion" className="text-brand-600">{part.slice(2, -2)}</Link>;
      return part;
    });
  return (
    <>
      <h1>{doc.title}</h1>
      {doc.blocks.map((b, i) =>
        "h" in b ? <h2 key={i}>{b.h}</h2> : "p" in b ? <p key={i}>{render(b.p)}</p> : <ul key={i}>{b.ul.map((li, k) => <li key={k}>{render(li)}</li>)}</ul>,
      )}
    </>
  );
}
