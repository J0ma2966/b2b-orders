import { getT } from "@/lib/i18n/server";

// П7: ссылка на выгрузку в Excel с текущими фильтрами страницы
export async function ExportLink({ href }: { href: string }) {
  const t = await getT();
  return (
    <a href={href} download className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100">
      <span aria-hidden>⤓</span>
      {t("Скачать в Excel")}
    </a>
  );
}
