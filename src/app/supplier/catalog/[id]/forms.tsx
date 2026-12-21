"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Card, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { ProductFields, type ProductDefaults } from "@/components/catalog/product-fields";
import { UnitRows } from "@/components/catalog/unit-rows";
import { initialFormState } from "@/lib/forms";
import { fileUrl } from "@/lib/storage-url";
import { saveProductCardAction, stockOperationAction } from "../actions";
import { useT } from "@/lib/i18n/client";

type UnitView = { id: string; label: string; price: string; isActive: boolean; minQty: string; physical: number; reserved: number; baseUnitId: string | null; baseQty: number | null; baseLabel: string | null };

// Вся карточка товара — одна форма и одна кнопка «Сохранить»: описание, фото, цены и единицы
export function ProductCardForm({
  productId,
  categories,
  photos,
  defaults,
  units,
}: {
  productId: string;
  categories: { id: string; name: string }[];
  photos: string[];
  defaults: ProductDefaults;
  units: UnitView[];
}) {
  const t = useT();
  const [state, action, pending] = useActionState(saveProductCardAction, initialFormState);
  // Основой может быть единица, которая сама ни в чём не считается
  const bases = units.filter((u) => !u.baseUnitId);
  return (
    <ActionForm key={state.at ?? "card"} action={action} pending={pending} className="space-y-4" data-testid="product-card-form">
      <input type="hidden" name="productId" value={productId} />
      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <h2 className="mb-3 font-semibold">{t("Описание и фото")}</h2>
          <div className="space-y-4">
            {photos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {photos.map((p) => (
                  <label key={p} className="relative block">
                    <img src={fileUrl(p)!} alt="" className="size-20 rounded-lg bg-white object-contain ring-1 ring-gray-200" />
                    <span className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                      <input type="checkbox" name="removePhoto" value={p} /> {t("убрать")}
                    </span>
                  </label>
                ))}
              </div>
            )}
            <ProductFields state={state} categories={categories} defaults={defaults} />
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <h2 className="mb-3 font-semibold">{t("Цены и единицы")}</h2>
          <div className="space-y-3">
            {units.map((u) => (
              <UnitBlock key={u.id} unit={u} bases={units.some((x) => x.baseUnitId === u.id) ? null : bases.filter((b) => b.id !== u.id)} />
            ))}
            <details>
              <summary className="cursor-pointer text-sm text-brand-600">{t("Добавить единицу продажи")}</summary>
              <div className="mt-2">
                <UnitRows initial={0} />
              </div>
            </details>
          </div>
        </Card>
      </div>
      {/* Одна кнопка для всей карточки — всегда видна, над нижним меню телефона */}
      <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-3 rounded-2xl bg-surface/95 p-3 shadow-lg ring-1 ring-gray-200 backdrop-blur md:bottom-4">
        <SubmitButton className="min-h-11 px-8" data-testid="product-save">{t("Сохранить")}</SubmitButton>
        <div className="min-w-0 flex-1 [&>*]:mb-0">
          <FormMessage state={state} />
        </div>
      </div>
    </ActionForm>
  );
}

function UnitBlock({ unit: u, bases }: { unit: UnitView; bases: { id: string; label: string }[] | null }) {
  const t = useT();
  const [base, setBase] = useState(u.baseUnitId ?? "");
  return (
    <div className="rounded-lg p-3 ring-1 ring-gray-200" data-testid="unit-block">
      <input type="hidden" name="existingId" value={u.id} />
      <div className="flex items-center justify-between gap-2">
        <b className="text-sm">{t(u.label)}</b>
        <label className="flex items-center gap-1 text-xs text-gray-600">
          <input type="checkbox" name={`active_${u.id}`} defaultChecked={u.isActive} /> {t("продаётся")}
        </label>
      </div>
      <div className="mt-2 grid grid-cols-2 items-start gap-2">
        <Field label="Цена, сум">
          <Input name="existingPrice" inputMode="decimal" defaultValue={u.price} placeholder={t("без цены")} />
        </Field>
        <Field label="Минимум в заказе" hint="0 или пусто: без минимума">
          <Input name="existingMin" inputMode="decimal" defaultValue={u.minQty} placeholder="0" />
        </Field>
      </div>
      {/* Л4: «1 коробка = 24 шт.» — остаток один, в базовой единице */}
      {bases && bases.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-gray-50 px-2 py-2">
          <input type="hidden" name="linkUnit" value={u.id} />
          <span className="text-sm font-medium whitespace-nowrap">1 {t(u.label)} =</span>
          {base && (
            <div className="w-20">
              <Input name={`link_ratio_${u.id}`} inputMode="decimal" defaultValue={u.baseQty ? String(u.baseQty) : ""} placeholder="24" aria-label={t("Сколько")} required />
            </div>
          )}
          <div className="min-w-28 flex-1">
            <Select name={`link_base_${u.id}`} value={base} onChange={(e) => setBase(e.target.value)} aria-label={t("Единиц")}>
              <option value="">{t("— свой остаток")}</option>
              {bases.map((b) => (
                <option key={b.id} value={b.id}>{t(b.label)}</option>
              ))}
            </Select>
          </div>
        </div>
      )}
    </div>
  );
}

const OPS = [
  ["INCOME", "Приход"],
  ["WRITE_OFF", "Списание"],
  ["ADJUSTMENT", "Корректировка ±"],
] as const;

export function StockForm({ units }: { units: { id: string; label: string }[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(stockOperationAction, initialFormState);
  const [type, setType] = useState<string>("INCOME");
  return (
    <ActionForm key={state.at ?? "s"} action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Единица" name="unitId">
          <Select name="unitId">
            {units.map((u) => (
              <option key={u.id} value={u.id}>{t(u.label)}</option>
            ))}
          </Select>
        </Field>
        <Field label="Операция" name="type">
          <Select name="type" value={type} onChange={(e) => setType(e.target.value)}>
            {OPS.map(([v, l]) => (
              <option key={v} value={v}>{t(l)}</option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Количество" name="qty" error={state.fieldErrors?.qty} hint={type === "ADJUSTMENT" ? "Со знаком: -3 или 5" : undefined}>
        <Input name="qty" inputMode="decimal" required />
      </Field>
      <Field label={type === "INCOME" ? "Основание (необязательно)" : "Основание"} name="reason" error={state.fieldErrors?.reason}>
        <Input name="reason" placeholder={t(type === "INCOME" ? "Накладная №…" : "Причина")} required={type !== "INCOME"} />
      </Field>
      <SubmitButton variant="secondary">{t("Провести")}</SubmitButton>
    </ActionForm>
  );
}
