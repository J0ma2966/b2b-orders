"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { initialFormState } from "@/lib/forms";
import { REPLACEMENT_REASONS } from "@/lib/replacement-core";
import { createReplacementAction } from "@/app/shop/replacements/actions";
import { assignReplacementAction, creditReplacementAction, decideReplacementAction, returnedStatusAction } from "@/app/supplier/replacements/actions";
import { completeReplacementAction } from "@/app/courier/replacements/actions";
import type { ReturnedStatus } from "@/generated/prisma/enums";
import { useT } from "@/lib/i18n/client";
import { PhotoInput } from "@/components/ui/photo-input";

export function NewReplacementForm({ orderId, items }: { orderId: string; items: { id: string; label: string }[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(createReplacementAction, initialFormState);
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <Field label="Товар" name="orderItemId" error={fe.orderItemId}>
        <Select name="orderItemId" defaultValue={v.orderItemId ?? (items.length === 1 ? items[0].id : "")}>
          <option value="">{t("— выберите —")}</option>
          {items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Количество" name="qty" error={fe.qty}>
          <Input name="qty" inputMode="decimal" defaultValue={v.qty ?? "1"} />
        </Field>
        <Field label="Причина" name="reason" error={fe.reason}>
          <Select name="reason" defaultValue={v.reason ?? ""}>
            <option value="">{t("— выберите —")}</option>
            {REPLACEMENT_REASONS.map((r) => <option key={r} value={r}>{t(r)}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Комментарий" name="comment" error={fe.comment}>
        <Textarea name="comment" defaultValue={v.comment} />
      </Field>
      <PhotoInput name="photos" label="Фото" hint="До 4 фото, JPG/PNG/WEBP до 10 МБ каждое" max={4} />
      <Field label="Видео" name="videos" hint="MP4, WEBM, MOV до 50 МБ">
        <Input name="videos" type="file" accept="video/mp4,video/webm,video/quicktime" />
      </Field>
      <SubmitButton pendingText="Отправляю…">{t("Отправить заявку")}</SubmitButton>
    </ActionForm>
  );
}

// Решение по заявке одной формой: «Заменить товар» / «Зачесть деньгами» / «Отказать».
// Комментарий общий; для отказа он обязателен (магазин увидит причину).
export function DecideReplacementForm({ id, credit, canReplace }: { id: string; credit: string; canReplace: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(decideReplacementAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <Field label="Комментарий магазину" name="comment" hint="Для отказа — обязательно" error={state.fieldErrors?.comment}>
        <Input name="comment" defaultValue={state.values?.comment} />
      </Field>
      <div className="grid gap-2.5">
        <SubmitButton name="decision" value="approve" className="min-h-12 w-full text-[15px]" disabled={!canReplace} pendingText="Сохраняем…" confirm="Заменить товар? Новый товар зарезервируется на складе." data-testid="decide-approve">
          {t("Заменить товар")}
        </SubmitButton>
        <SubmitButton name="decision" value="credit" variant="secondary" className="min-h-12 w-full text-[15px]" pendingText="Сохраняем…" confirm="Зачесть стоимость в баланс магазина? Товар не меняется." data-testid="decide-credit">
          {t("Зачесть деньгами · {sum}", { sum: credit })}
        </SubmitButton>
        <SubmitButton name="decision" value="reject" variant="dangerSoft" className="min-h-12 w-full text-[15px]" pendingText="Сохраняем…" confirm="Отказать магазину в замене?" data-testid="decide-reject">
          {t("Отказать")}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

// Л5: вместо замены уменьшить долг магазина на стоимость товара
export function CreditReplacementForm({ id, amount }: { id: string; amount: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(creditReplacementAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <p className="text-sm text-gray-600">{t("Товар не меняется: долг магазина уменьшится на {sum} по цене из заказа.", { sum: amount })}</p>
      <Field label="Комментарий магазину" name="comment">
        <Input name="comment" defaultValue={state.values?.comment} />
      </Field>
      <SubmitButton variant="secondary" className="min-h-12 w-full text-[15px]" pendingText="Сохраняем…" confirm="Зачесть стоимость в баланс магазина?">{t("Зачесть деньгами")}</SubmitButton>
    </ActionForm>
  );
}

export function AssignReplacementForm({ id, couriers, orders }: { id: string; couriers: { id: string; name: string }[]; orders: { id: string; label: string }[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(assignReplacementAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <Field label="Отдельным заданием доставщику" name="courierId">
        <Select name="courierId" defaultValue="">
          <option value="">—</option>
          {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      {orders.length > 0 && (
        <Field label="или вместе с новым заказом магазина" name="orderId">
          <Select name="orderId" defaultValue="">
            <option value="">—</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </Select>
        </Field>
      )}
      <SubmitButton className="min-h-12 w-full text-[15px]" pendingText="Сохраняем…">{t("Назначить")}</SubmitButton>
    </ActionForm>
  );
}

export function CompleteReplacementForm({ id }: { id: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(completeReplacementAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <PhotoInput name="photos" label="Фото забранного товара" hint="До 4 фото, JPG/PNG/WEBP до 10 МБ каждое" max={4} />
      <Field label="Комментарий" name="comment">
        <Input name="comment" />
      </Field>
      <SubmitButton className="min-h-14 w-full rounded-xl text-lg font-bold" pendingText="…" confirm="Подтвердить: новый товар передан, старый забран?">{t("Передал новый, забрал старый")}</SubmitButton>
    </ActionForm>
  );
}

// Возвращённый товар: решение одной кнопкой — «Годен, на склад» / «Брак» / «Списать»
export function ReturnedStatusForm({ id, current }: { id: string; current: ReturnedStatus }) {
  const t = useT();
  const [state, action, pending] = useActionState(returnedStatusAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <ActionForm action={action} pending={pending} className="mt-3 space-y-2.5">
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <Input name="comment" placeholder={t("Комментарий (необязательно)")} aria-label={t("Комментарий")} />
      <div className="grid gap-2.5">
        <SubmitButton name="status" value="BACK_TO_STOCK" className="min-h-12 w-full bg-emerald-600 text-[15px] text-white ring-emerald-600 hover:bg-emerald-700" pendingText="Сохраняем…" confirm="Товар годен? Он вернётся в остаток на складе." data-testid="returned-stock">
          {t("Годен — вернуть на склад")}
        </SubmitButton>
        <div className="grid grid-cols-2 gap-2.5">
          {current !== "DEFECTIVE" && (
            <SubmitButton name="status" value="DEFECTIVE" variant="secondary" className="min-h-12 w-full bg-amber-50 text-[15px] text-amber-900 ring-amber-300" pendingText="Сохраняем…" confirm="Отметить как брак?" data-testid="returned-defective">
              {t("Брак")}
            </SubmitButton>
          )}
          <SubmitButton name="status" value="WRITTEN_OFF" variant="dangerSoft" className={current === "DEFECTIVE" ? "col-span-2 min-h-12 w-full text-[15px]" : "min-h-12 w-full text-[15px]"} pendingText="Сохраняем…" confirm="Списать товар? Это окончательно." data-testid="returned-writeoff">
            {t("Списать")}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
