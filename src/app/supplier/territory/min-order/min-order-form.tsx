"use client";

import { useActionState, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { Button, Field, Input, cn } from "@/components/ui";
import { NumInput, formatDigits } from "@/components/ui/num-input";
import { initialFormState } from "@/lib/forms";
import { useT } from "@/lib/i18n/client";
import { deleteMinOrderLimitAction, saveMinOrderLimitAction } from "../../actions";

type Limit = { id: string; name: string; amount: number; territoryIds: string[] };
type Place = { id: string; name: string; label: string; limitId: string | null; shops: number };

// Цвет лимита — по порядку, чтобы районы одного лимита было видно в общем списке
const TONES = ["bg-violet-100 text-violet-800", "bg-amber-100 text-amber-800", "bg-sky-100 text-sky-800", "bg-rose-100 text-rose-800", "bg-emerald-100 text-emerald-800"];
const tone = (i: number) => TONES[i % TONES.length];
const DOTS = ["bg-violet-500", "bg-amber-500", "bg-sky-500", "bg-rose-500", "bg-emerald-500"];

export function MinOrderBoard({ limits, territories }: { limits: Limit[]; territories: Place[] }) {
  const t = useT();
  // id открытого на изменение лимита; "new" — форма нового лимита
  const [open, setOpen] = useState<string | null>(limits.length === 0 ? "new" : null);
  const free = territories.filter((p) => p.limitId === null);
  return (
    <div className="space-y-4">
      {limits.map((l, i) =>
        open === l.id ? (
          <LimitForm key={l.id} limit={l} limits={limits} territories={territories} onDone={() => setOpen(null)} />
        ) : (
          <article key={l.id} data-limit={l.name} className="rounded-2xl p-4 ring-1 ring-gray-200">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={cn("size-3 shrink-0 rounded-full", DOTS[i % DOTS.length])} aria-hidden />
                  <h3 className="truncate font-semibold">{l.name}</h3>
                </div>
                <div className="mt-1 text-2xl font-bold tabular-nums">{t.money(l.amount)}</div>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setOpen(l.id)}>
                  <Pencil className="size-4" aria-hidden />
                  {t("Изменить")}
                </Button>
                <DeleteButton id={l.id} />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {l.territoryIds.length === 0 ? (
                <span className="text-sm text-amber-700">{t("Районы не отмечены — лимит пока нигде не действует")}</span>
              ) : (
                l.territoryIds.map((id) => {
                  const p = territories.find((x) => x.id === id);
                  return (
                    <span key={id} className={cn("rounded-full px-3 py-1 text-sm font-medium", tone(i))} title={p?.label}>
                      {p?.name}
                    </span>
                  );
                })
              )}
            </div>
          </article>
        ),
      )}

      {open === "new" ? (
        <LimitForm limits={limits} territories={territories} onDone={() => setOpen(null)} canCancel={limits.length > 0} />
      ) : (
        <Button variant="secondary" onClick={() => setOpen("new")} className="w-full border-2 border-dashed border-gray-300 ring-0">
          <Plus className="size-4" aria-hidden />
          {t("Новый лимит")}
        </Button>
      )}

      <section className="rounded-2xl bg-gray-50 p-4">
        <h3 className="text-sm font-semibold">{t("Без минимума: {n}", { n: free.length })}</h3>
        {free.length === 0 ? (
          <p className="mt-1 text-sm text-gray-500">{t("Во всех ваших районах есть минимальная сумма заказа.")}</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-gray-500">{t("Здесь магазины заказывают на любую сумму.")}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {free.map((p) => (
                <span key={p.id} className="rounded-full bg-surface px-3 py-1 text-sm ring-1 ring-gray-200" title={p.label}>
                  {p.name}
                </span>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function LimitForm({ limit, limits, territories, onDone, canCancel = true }: { limit?: Limit; limits: Limit[]; territories: Place[]; onDone: () => void; canCancel?: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveMinOrderLimitAction, initialFormState);
  const [on, setOn] = useState(() => new Set(limit?.territoryIds ?? []));
  useEffect(() => {
    if (state.at) onDone();
  }, [state.at, onDone]);
  const other = (p: Place) => (p.limitId && p.limitId !== limit?.id ? limits.find((l) => l.id === p.limitId) : undefined);
  const toggle = (id: string) =>
    setOn((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const moving = territories.filter((p) => on.has(p.id) && other(p)).length;
  const shops = territories.filter((p) => on.has(p.id)).reduce((s, p) => s + p.shops, 0);
  const v = state.values;
  const fe = state.fieldErrors ?? {};
  return (
    <ActionForm action={action} pending={pending} className="space-y-4 rounded-2xl p-4 ring-2 ring-brand-500">
      <h3 className="font-semibold">{limit ? t("Изменить лимит") : t("Новый лимит")}</h3>
      <FormMessage state={state.at ? initialFormState : state} />
      {limit && <input type="hidden" name="id" value={limit.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Название" name="name" required error={fe.name} hint="Например: Город, Дальние районы">
          <Input name="name" maxLength={60} defaultValue={v?.name ?? limit?.name ?? ""} placeholder={t("Город")} />
        </Field>
        <Field label="Минимальная сумма заказа, сум" name="amount" required error={fe.amount}>
          <NumInput name="amount" group defaultValue={v?.amount ?? (limit ? formatDigits(String(Math.round(limit.amount))) : "")} placeholder="1 000 000" />
        </Field>
      </div>
      <div>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-medium text-gray-700">{t("Районы, где действует лимит")}</span>
          <span className="flex gap-3 text-sm">
            <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setOn(new Set(territories.filter((p) => !other(p)).map((p) => p.id)))}>
              {t("Все свободные")}
            </button>
            <button type="button" className="font-medium text-gray-500 hover:underline" onClick={() => setOn(new Set())}>
              {t("Снять все")}
            </button>
          </span>
        </div>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {territories.map((p) => {
            const checked = on.has(p.id);
            const o = other(p);
            return (
              <li key={p.id}>
                <label
                  className={cn(
                    "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ring-1 select-none",
                    checked ? "bg-brand-50 ring-brand-500" : "bg-surface ring-gray-200 hover:ring-gray-400",
                  )}
                >
                  <input type="checkbox" name="territoryIds[]" value={p.id} checked={checked} onChange={() => toggle(p.id)} className="size-4" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block truncate text-xs text-gray-500">
                      {[p.label !== p.name ? p.label : null, t("магазинов: {n}", { n: p.shops })].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {o && (
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", checked ? "bg-amber-100 text-amber-800" : "bg-gray-100 text-gray-600")}>
                      {checked ? t("уйдёт из «{name}»", { name: o.name }) : t("в «{name}»", { name: o.name })}
                    </span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-sm text-gray-500">
          {t("Отмечено районов: {n}, магазинов в них: {s}", { n: on.size, s: shops })}
          {moving > 0 && <span className="text-amber-700"> · {t("Район может быть только в одном лимите: {n} перейдут в этот", { n: moving })}</span>}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton>{limit ? t("Сохранить") : t("Создать лимит")}</SubmitButton>
        {canCancel && (
          <Button type="button" variant="ghost" onClick={onDone}>
            {t("Отмена")}
          </Button>
        )}
      </div>
    </ActionForm>
  );
}

function DeleteButton({ id }: { id: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(deleteMinOrderLimitAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="ghost" pendingText="Удаление…" confirm="Удалить лимит? Его районы останутся без минимальной суммы." aria-label={t("Удалить лимит")}>
        <Trash2 className="size-4" aria-hidden />
        {t("Удалить")}
      </SubmitButton>
      {state.error && <span className="text-xs text-red-600">{t(state.error)}</span>}
    </ActionForm>
  );
}
