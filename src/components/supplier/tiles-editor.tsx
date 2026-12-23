"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { cn, actionLink } from "@/components/ui";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { saveHomeTilesAction } from "@/app/supplier/actions";
import { tileGroups } from "@/app/supplier/tiles";
import type { SalesMode } from "@/app/supplier/nav";
import { TILE_TONE } from "./tile-tone";

// «Настроить плитки»: галочка — плитка на главной; меню не меняется
export function TilesEditor({ mode, hidden }: { mode: SalesMode | null; hidden: string[] }) {
  const t = useT();
  const groups = tileGroups(mode);
  const [state, action, pending] = useActionState(saveHomeTilesAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-4" data-testid="tiles-editor">
      <FormMessage state={state} />
      <p className="text-sm text-gray-600">{t("Отметьте плитки, которые нужны на главной. В меню все разделы остаются.")}</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((g) => (
          <fieldset key={g.key} className="rounded-2xl bg-surface p-3 ring-1 ring-gray-200">
            <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
              <span className={cn("size-2.5 rounded-full", TILE_TONE[g.key].dot)} aria-hidden />
              {t(g.label)}
            </legend>
            <div className="grid gap-1 sm:grid-cols-2">
              {g.tiles.map((i) => {
                const Icon = i.icon;
                return (
                  <label key={i.href} className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-sm hover:bg-gray-50">
                    <input type="checkbox" name="show" value={i.href} defaultChecked={!hidden.includes(i.href)} className="size-4" />
                    <span className={cn("grid size-7 place-items-center rounded-lg", TILE_TONE[g.key].icon)} aria-hidden><Icon className="size-4" /></span>
                    {t(i.label)}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton data-testid="tiles-save">{t("Сохранить")}</SubmitButton>
        <Link href="/supplier" className={cn(actionLink, "bg-gray-50 text-gray-800 ring-gray-300")}>{t("Отмена")}</Link>
      </div>
    </ActionForm>
  );
}
