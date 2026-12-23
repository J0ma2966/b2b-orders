"use client";

import { useId, useState } from "react";
import { Paperclip } from "lucide-react";
import { useT } from "@/lib/i18n/client";

// Выбор файла на русском/узбекском: вместо браузерного «Choose File / No file chosen» —
// крупная кнопка «Выбрать файл» и имя выбранного файла под ней.
export function FileInput({ name, accept, required, label = "Выбрать файл", testId }: { name: string; accept?: string; required?: boolean; label?: string; testId?: string }) {
  const t = useT();
  const id = useId();
  const [file, setFile] = useState("");
  return (
    <div>
      <input id={id} name={name} type="file" accept={accept} required={required} className="peer sr-only" onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")} data-testid={testId} />
      <label
        htmlFor={id}
        className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-surface px-4 text-[15px] font-semibold text-brand-700 ring-1 ring-brand-300 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 hover:bg-brand-50"
      >
        <Paperclip className="size-4" aria-hidden />
        {file ? t("Выбрать другой файл") : t(label)}
      </label>
      <p className="mt-1.5 truncate text-center text-sm text-gray-600">{file || t("Файл не выбран")}</p>
    </div>
  );
}
