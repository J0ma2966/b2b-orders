import { api, json, requestLocale } from "@/lib/api/http";
import { legalInfo } from "@/lib/legal";
import { PRIVACY, type PrivacyBlock } from "@/lib/privacy-text";

// Политика конфиденциальности для экрана в приложении, без входа. ?lang=ru|uz.
// Текст тот же, что на странице /privacy: блоки «заголовок», «абзац», «список».
export const GET = api(async (req) => {
  const L = legalInfo();
  const locale = requestLocale(req);
  const doc = PRIVACY[locale];
  const contact = [L.email, L.phone].filter(Boolean).join(", ");
  const fill = (s: string) => s.replaceAll("{updated}", L.updated).replaceAll("{operator}", L.operator).replaceAll("{contact}", contact).replace(/\[\[([^\]]+)\]\]/g, "$1");
  const blocks = doc.blocks.map((b: PrivacyBlock) => ("h" in b ? { type: "heading", text: b.h } : "p" in b ? { type: "paragraph", text: fill(b.p) } : { type: "list", items: b.ul.map(fill) }));
  return json(
    {
      locale,
      title: doc.title,
      updated: L.updated,
      operator: L.operator,
      contact: { email: L.email, phone: L.phone },
      // Страницы на сайте (для кнопки «Открыть в браузере»)
      url: "/privacy",
      accountDeletionUrl: "/account-deletion",
      blocks,
    },
    200,
    { "Cache-Control": "public, max-age=3600" },
  );
});
