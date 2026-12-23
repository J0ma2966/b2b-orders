"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui";
import type { FormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { PRODUCT_PHOTO_BYTES } from "@/lib/image-compress";
import { PhotoInput } from "@/components/ui/photo-input";

export type ProductDefaults = Partial<Record<"name" | "description" | "brand" | "sku" | "categoryId" | "weightKg" | "attributes", string>> & {
  isAvailable?: boolean;
  allowReplacement?: boolean;
};

// Карточка товара (ТЗ п. 14). Сверху — главное: название, категория, фото, цены (prices).
// Редкие поля (бренд, артикул, вес, описание, характеристики) — под кнопкой «Ещё поля».
// photos — уже загруженные фото (карточка существующего товара), показываются над кнопками «Снять фото».
export function ProductFields({
  state,
  categories,
  defaults = {},
  photos,
  prices,
}: {
  state: FormState;
  categories: { id: string; name: string }[];
  defaults?: ProductDefaults;
  photos?: ReactNode;
  prices?: ReactNode;
}) {
  const t = useT();
  const e = state.fieldErrors ?? {};
  const v = { ...defaults, ...state.values } as Record<string, string | undefined>;
  // Ошибка в редком поле — раскрываем «Ещё поля», чтобы её было видно
  const moreError = !!(e.brand || e.weightKg || e.description || e.attributes);
  return (
    <div className="space-y-4">
      <Field label="Название" name="name" error={e.name}>
        <Input name="name" defaultValue={v.name} required />
      </Field>
      <Field label="Категория" name="categoryId" error={e.categoryId}>
        <Select name="categoryId" defaultValue={v.categoryId ?? ""}>
          <option value="">{t("Без категории")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
      </Field>
      {photos}
      <PhotoInput
        name="photos"
        label={photos ? "Добавить ещё фото" : "Фото товара (обязательно)"}
        error={e.photos}
        hint={photos ? "До 8 фото. Подойдёт любое фото с телефона — оно само сожмётся" : "Без фото магазин не отличит похожие товары. До 8 фото с телефона — они сами сожмутся"}
        max={8}
        compressTo={PRODUCT_PHOTO_BYTES}
        big
      />
      {prices}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex min-h-12 items-center gap-3 rounded-xl bg-surface px-3.5 text-[15px] ring-1 ring-gray-300">
          <input type="checkbox" name="isAvailable" defaultChecked={defaults.isAvailable ?? true} className="size-5" />
          {t("Показывать магазинам")}
        </label>
        <label className="flex min-h-12 items-center gap-3 rounded-xl bg-surface px-3.5 text-[15px] ring-1 ring-gray-300">
          <input type="checkbox" name="allowReplacement" defaultChecked={defaults.allowReplacement ?? true} className="size-5" />
          {t("Можно заменить по заявке")}
        </label>
      </div>
      <details className="group rounded-xl ring-1 ring-gray-300 open:p-3" open={moreError} data-testid="more-fields">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-xl bg-gray-50 px-3.5 text-[15px] font-semibold text-gray-800 group-open:mb-3 group-open:bg-transparent group-open:px-0">
          <span>{t("Ещё поля: бренд, вес, описание")}</span>
          <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Бренд" name="brand" error={e.brand}>
              <Input name="brand" defaultValue={v.brand} />
            </Field>
            <div data-testid="sku-readonly">
              <div className="mb-1 block text-sm font-medium text-gray-700">{t("Артикул")}</div>
              <div className="flex min-h-11 items-center rounded-xl bg-gray-100 px-3 py-2.5 text-base text-gray-700 sm:text-sm">
                {defaults.sku ? <span className="font-medium tabular-nums">{defaults.sku}</span> : <span className="text-gray-500">{t("Присвоится автоматически")}</span>}
              </div>
            </div>
            <Field label="Вес, кг" name="weightKg" error={e.weightKg}>
              <Input name="weightKg" inputMode="decimal" defaultValue={v.weightKg} />
            </Field>
          </div>
          <Field label="Описание" name="description" error={e.description}>
            <Textarea name="description" defaultValue={v.description} />
          </Field>
          <Field label="Характеристики" name="attributes" hint="Каждая с новой строки: «Объём: 1 л»">
            <Textarea name="attributes" defaultValue={v.attributes} placeholder={"Объём: 1 л\nСтрана: Узбекистан"} />
          </Field>
        </div>
      </details>
    </div>
  );
}
