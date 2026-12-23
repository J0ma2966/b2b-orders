"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Input, Select } from "@/components/ui";
import { UNIT_KINDS, UNIT_LABEL } from "@/lib/catalog";
import { useT } from "@/lib/i18n/client";

// Новые единицы продажи: единица, цена, начальный остаток (ТЗ п. 15, 18)
export function UnitRows({ initial = 1 }: { initial?: number }) {
  const t = useT();
  const [rows, setRows] = useState(() =>
    Array.from({ length: initial }, (_, i) => i),
  );
  const [kinds, setKinds] = useState<Record<number, string>>({});
  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[1fr_1fr_1fr_auto] gap-2 text-xs text-gray-500 sm:grid">
        <span>{t("Единица")}</span>
        <span>{t("Цена, сум")}</span>
        <span>{t("Начальный остаток")}</span>
        <span className="w-8" />
      </div>
      {rows.map((key, i) => (
        <div
          key={key}
          className="grid grid-cols-2 gap-2 rounded-xl bg-gray-50 p-3 ring-1 ring-gray-200 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end sm:bg-transparent sm:p-0 sm:ring-0"
          data-testid="unit-row"
        >
          <div className="col-span-2 flex gap-2 sm:col-span-1">
            <Select
              name="unitKind"
              aria-label={t("Единица")}
              defaultValue={i === 0 ? "PIECE" : "BOX"}
              onChange={(e) => setKinds({ ...kinds, [key]: e.target.value })}
            >
              {UNIT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(UNIT_LABEL[k])}
                </option>
              ))}
            </Select>
            <Input
              name="unitName"
              aria-label={t("Название единицы")}
              placeholder={t("Название")}
              className={kinds[key] === "OTHER" ? "" : "hidden"}
            />
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700 sm:hidden">
              {t("Цена, сум")}
            </span>
            <Input
              name="unitPrice"
              aria-label={t("Цена")}
              inputMode="decimal"
              placeholder={t("Цена")}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700 sm:hidden">
              {t("Остаток")}
            </span>
            <Input
              name="unitQty"
              aria-label={t("Начальный остаток")}
              inputMode="decimal"
              placeholder={t("Остаток")}
            />
          </label>
          {rows.length > 1 ? (
            <button
              type="button"
              className="col-span-2 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-red-50 px-3 text-sm font-semibold text-red-700 ring-1 ring-red-200 sm:col-span-1"
              onClick={() => setRows(rows.filter((r) => r !== key))}
              aria-label={t("Убрать единицу")}
            >
              <Trash2 className="size-4" aria-hidden />
              <span className="sm:hidden">{t("Убрать единицу")}</span>
            </button>
          ) : (
            // Одну-единственную единицу убрать нельзя — кнопку не показываем
            <span className="hidden w-11 sm:block" />
          )}
        </div>
      ))}
      <button
        type="button"
        className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-brand-50 px-4 text-[15px] font-semibold text-brand-800 ring-1 ring-brand-200 sm:w-auto"
        onClick={() => setRows([...rows, Math.max(-1, ...rows) + 1])}
        data-testid="add-unit"
      >
        <Plus className="size-4" aria-hidden />
        {t("Добавить единицу (коробка, блок…)")}
      </button>
      <p className="text-sm leading-snug text-gray-600">
        {t(
          "Без цены заказ в этой единице невозможен. Остаток каждой единицы ведётся отдельно.",
        )}
      </p>
    </div>
  );
}
