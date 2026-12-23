"use client";

import { NumInput, formatDigits } from "@/components/ui/num-input";

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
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
import { BigPhotos } from "@/components/ui/big-photos";
import { compressImage, PRODUCT_PHOTO_BYTES } from "@/lib/image-compress";
import { showToast } from "@/components/ui/toast";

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
  const [removing, setRemoving] = useState<string[]>([]);
  const toggleRemove = (p: string) => setRemoving((r) => (r.includes(p) ? r.filter((x) => x !== p) : [...r, p]));
  // «Изменить фото»: новое фото показывается на месте старого и уходит на сервер вместе с «Сохранить»
  const [replacing, setReplacing] = useState<{ old: string; file: File; url: string }[]>([]);
  const [compressing, setCompressing] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const replaceFiles = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  // После сохранения отметки «убрать» и «изменить» больше не нужны
  const [savedAt, setSavedAt] = useState(state.at);
  if (state.ok && state.at !== savedAt) {
    setSavedAt(state.at);
    setRemoving([]);
    setReplacing([]);
  }
  useEffect(() => {
    if (!replaceFiles.current) return;
    const dt = new DataTransfer();
    replacing.forEach((r) => dt.items.add(r.file));
    replaceFiles.current.files = dt.files;
  }, [replacing, state.at]);
  async function pickReplacement(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    const old = target.current;
    if (!file || !old) return;
    setCompressing(true);
    try {
      const small = await compressImage(file, PRODUCT_PHOTO_BYTES);
      setReplacing((r) => [...r.filter((x) => x.old !== old), { old, file: small, url: URL.createObjectURL(small) }]);
      setRemoving((r) => r.filter((x) => x !== old));
    } catch {
      showToast({ title: t("Не удалось сжать фото, выберите другое"), tone: "info" });
    } finally {
      setCompressing(false);
    }
  }
  return (
    <ActionForm key={state.at ?? "card"} action={action} pending={pending} className="space-y-4" data-testid="product-card-form">
      <input type="hidden" name="productId" value={productId} />
      <div>
        <Card>
          <h2 className="mb-3 font-semibold">{t("Товар")}</h2>
          <div className="space-y-4">
            {removing.filter((p) => photos.includes(p)).map((p) => <input key={p} type="hidden" name="removePhoto" value={p} />)}
            {replacing.filter((r) => photos.includes(r.old)).map((r) => <input key={r.old} type="hidden" name="replaceOf" value={r.old} />)}
            <input ref={replaceFiles} type="file" name="photoReplace" multiple className="sr-only" tabIndex={-1} aria-hidden="true" />
            <input ref={picker} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pickReplacement} data-testid="photo-replace-input" />
            <ProductFields
              state={state}
              categories={categories}
              defaults={defaults}
              photos={
                photos.length > 0 ? (
                  <div>
                    <div className="mb-2 text-sm font-medium text-gray-700">{t("Фото товара")}</div>
                    {/* Фото крупно и по центру; «Изменить» и «Убрать» срабатывают при «Сохранить» */}
                    <BigPhotos
                      items={photos.map((p) => {
                        const r = replacing.find((x) => x.old === p);
                        return { key: p, url: r?.url ?? fileUrl(p)!, fresh: !!r };
                      })}
                      onToggle={toggleRemove}
                      onReplace={(p) => {
                        target.current = p;
                        picker.current?.click();
                      }}
                      removed={(p) => removing.includes(p)}
                      testId="product-photos"
                    />
                    {compressing && <p className="mt-2 text-center text-sm text-gray-600" role="status">{t("Сжимаем фото…")}</p>}
                  </div>
                ) : undefined
              }
              prices={
                <div data-testid="product-prices">
                  <div className="mb-2 text-[15px] font-semibold text-gray-800">{t("Цены и единицы")}</div>
                <div className="space-y-3">
                  {units.map((u) => (
                    <UnitBlock key={u.id} unit={u} bases={units.some((x) => x.baseUnitId === u.id) ? null : bases.filter((b) => b.id !== u.id)} />
                  ))}
                  <details className="group">
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-1.5 rounded-xl bg-brand-50 px-4 text-[15px] font-semibold text-brand-800 ring-1 ring-brand-200 group-open:mb-2">
                      {t("Добавить единицу продажи")}
                    </summary>
                    <div className="mt-2">
                      <UnitRows initial={0} />
                    </div>
                  </details>
                </div>
                </div>
              }
            />
          </div>
        </Card>
      </div>
      {/* Одна кнопка для всей карточки — всегда видна, над нижним меню телефона */}
      <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-3 rounded-2xl bg-surface/95 p-3 shadow-lg ring-1 ring-gray-200 backdrop-blur md:bottom-4">
        <SubmitButton className="min-h-12 w-full text-base sm:w-auto sm:px-10" data-testid="product-save">{t("Сохранить")}</SubmitButton>
        <div className="min-w-0 flex-1 basis-full empty:hidden sm:basis-auto [&>*]:mb-0">
          <FormMessage state={state} />
        </div>
      </div>
    </ActionForm>
  );
}

// single: у товара одна единица — отдельная галочка не нужна, хватает «Показывать магазинам»
function UnitBlock({ unit: u, bases, single }: { unit: UnitView; bases: { id: string; label: string }[] | null; single?: boolean }) {
  const t = useT();
  const [base, setBase] = useState(u.baseUnitId ?? "");
  return (
    <div className="rounded-lg p-3 ring-1 ring-gray-200" data-testid="unit-block">
      <input type="hidden" name="existingId" value={u.id} />
      <div className="flex items-center justify-between gap-2">
        <b className="text-sm">{t(u.label)}</b>
        {single && u.isActive ? (
          <input type="hidden" name={`active_${u.id}`} value="on" />
        ) : (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-gray-50 px-3 text-[15px] font-medium text-gray-800 ring-1 ring-gray-300">
            <input type="checkbox" className="size-5 accent-brand-600" name={`active_${u.id}`} defaultChecked={u.isActive} /> {t("Можно заказать")}
          </label>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 items-start gap-2">
        <Field label="Цена, сум">
          <NumInput name="existingPrice" group defaultValue={u.price ? formatDigits(String(Math.round(Number(u.price)))) : ""} placeholder={t("без цены")} />
        </Field>
        <Field label="Минимум в заказе" hint="Пусто — сколько угодно">
          <Input name="existingMin" inputMode="decimal" defaultValue={u.minQty === "0" ? "" : u.minQty} />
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
