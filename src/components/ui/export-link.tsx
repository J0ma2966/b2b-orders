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

// «Скачать Excel» внизу отчёта: большая кнопка на всю ширину; в файле — ровно то, что на экране
export async function ExportBar({ href, testId = "export-bar", hint = "В файле — то же, что на экране, за этот период" }: { href: string; testId?: string; hint?: string }) {
  const t = await getT();
  return (
    <div className="mt-6 space-y-1.5" data-testid={testId}>
      <a
        href={href}
        download
        className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-[15px] font-semibold text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100"
      >
        <span aria-hidden>⤓</span>
        {t("Скачать Excel")}
      </a>
      <p className="text-center text-sm text-gray-600">{t(hint)}</p>
    </div>
  );
}
