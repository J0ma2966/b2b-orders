"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/components/ui";
import { GROUP_TONE } from "@/components/shell/group-tone";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { saveHomeTilesAction } from "@/app/supplier/actions";

type Group = { key: string; label: string; items: { href: string; label: string; icon?: string }[] };

// «Настроить плитки»: галочка — плитка на главной; меню не меняется
export function TilesEditor({ groups, hidden }: { groups: Group[]; hidden: string[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveHomeTilesAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-4" data-testid="tiles-editor">
      <FormMessage state={state} />
      <p className="text-sm text-gray-600">{t("Отметьте разделы, которые нужны на главной. В меню все разделы остаются.")}</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((g) => (
          <fieldset key={g.key} className={cn("rounded-2xl bg-surface p-3 ring-1", GROUP_TONE[g.key].ring)}>
            <legend className={cn("px-1 text-sm font-semibold", GROUP_TONE[g.key].text)}>{t(g.label)}</legend>
            <div className="grid gap-1 sm:grid-cols-2">
              {g.items.map((i) => (
                <label key={i.href} className="flex items-center gap-2 rounded-xl px-2 py-2 text-sm hover:bg-gray-50">
                  <input type="checkbox" name="show" value={i.href} defaultChecked={!hidden.includes(i.href)} className="size-4" />
                  <Icon emoji={i.icon} className={cn("size-4", GROUP_TONE[g.key].text)} />
                  {t(i.label)}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton data-testid="tiles-save">{t("Сохранить")}</SubmitButton>
        <Link href="/supplier" className="text-sm text-gray-600">{t("Отмена")}</Link>
      </div>
    </ActionForm>
  );
}
