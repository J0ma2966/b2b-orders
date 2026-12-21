"use client";

import { Bike, Truck, Users } from "lucide-react";
import { cn } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { SALES_MODES } from "@/lib/sales-mode";

const ICON = { SELF: Truck, COURIERS: Bike, DEALERS: Users } as const;

// «Как вы продаёте?» — три большие карточки (регистрация и профиль компании)
export function SalesModeField({ defaultValue, error }: { defaultValue?: string | null; error?: string[] }) {
  const t = useT();
  return (
    <fieldset className="space-y-2" data-testid="sales-mode">
      <legend className="mb-1 text-sm font-medium">
        {t("Как вы продаёте?")} <span className="text-red-600" aria-hidden>*</span>
      </legend>
      <p className="mb-2 text-sm text-gray-500">{t("От ответа зависит, какие разделы будут в меню. Поменять можно в любой момент в профиле компании.")}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {SALES_MODES.map((m) => {
          const Svg = ICON[m.value];
          return (
            <label key={m.value} className="group relative flex cursor-pointer gap-3 rounded-2xl bg-surface p-3.5 ring-1 ring-gray-200 has-[:checked]:bg-brand-50 has-[:checked]:ring-2 has-[:checked]:ring-brand-600 sm:flex-col">
              <input type="radio" name="salesMode" value={m.value} defaultChecked={defaultValue === m.value} className="peer sr-only" required />
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700 group-has-[:checked]:bg-brand-600 group-has-[:checked]:text-white" aria-hidden>
                <Svg className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{t(m.label)}</span>
                <span className="mt-0.5 block text-sm text-gray-500">{t(m.hint)}</span>
              </span>
              <span className={cn("absolute top-3 right-3 hidden size-5 place-items-center rounded-full bg-brand-600 text-xs text-white group-has-[:checked]:grid")} aria-hidden>✓</span>
            </label>
          );
        })}
      </div>
      {error?.length ? <p className="text-sm text-red-600">{t(error[0])}</p> : null}
    </fieldset>
  );
}
