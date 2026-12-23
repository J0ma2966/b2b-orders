"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { initialFormState } from "@/lib/forms";
import { SUPPLIER_ACTION_CONFIRM, SUPPLIER_ACTION_LABEL, SUPPLIER_ACTION_NEEDS_REASON, type SupplierOrderAction } from "@/lib/order-core";
import { addForcedAction, assignCourierAction, forcedRequestAction, cancelRequestDecisionAction, orderCorrectionAction, orderStatusAction, readyAndAssignAction, resolveProblemAction } from "@/app/supplier/orders/actions";
import { useT } from "@/lib/i18n/client";

// part: "next" — только шаг вперёд (большая кнопка в карточке заказа), "rare" — отклонить/отменить (под «Ещё действия»)
export function OrderStatusForm({ orderId, actions, part }: { orderId: string; actions: SupplierOrderAction[]; part?: "next" | "rare" }) {
  const t = useT();
  const [state, action, pending] = useActionState(orderStatusAction, initialFormState);
  const [withReason, setWithReason] = useState<SupplierOrderAction | null>(null);
  const forward = part === "rare" ? [] : actions.filter((a) => !SUPPLIER_ACTION_NEEDS_REASON.includes(a));
  const negative = part === "next" ? [] : actions.filter((a) => SUPPLIER_ACTION_NEEDS_REASON.includes(a));
  // Действие из прошлого статуса могло исчезнуть после ответа сервера
  const current = withReason && negative.includes(withReason) ? withReason : null;
  return (
    <div className="space-y-3">
      <FormMessage state={state} />
      {forward.length > 0 && (
        <ActionForm action={action} pending={pending} className="flex flex-wrap gap-2">
          <input type="hidden" name="orderId" value={orderId} />
          {forward.map((a) => (
            <SubmitButton key={a} name="action" value={a} pendingText="…" confirm={SUPPLIER_ACTION_CONFIRM[a]} className={part === "next" ? "min-h-12 w-full px-6 text-base sm:w-auto" : undefined} data-testid={`order-${a}`}>{SUPPLIER_ACTION_LABEL[a]}</SubmitButton>
          ))}
        </ActionForm>
      )}
      {negative.length > 0 && !current && (
        <div className="flex flex-wrap gap-2">
          {negative.map((a) => (
            <button key={a} type="button" className="inline-flex min-h-10 items-center rounded-xl bg-red-50 px-3.5 text-sm font-semibold text-red-700 ring-1 ring-red-200" onClick={() => setWithReason(a)}>
              {t(SUPPLIER_ACTION_LABEL[a])}
            </button>
          ))}
        </div>
      )}
      {current && (
        <ActionForm action={action} pending={pending} className="space-y-3 rounded-lg bg-red-50 p-3">
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="action" value={current} />
          <Field label="Причина (её увидит магазин)" name="reason" error={state.fieldErrors?.reason}>
            <Input name="reason" defaultValue={state.values?.reason} />
          </Field>
          <div className="flex gap-2">
            <SubmitButton variant="danger" pendingText="…" confirm={SUPPLIER_ACTION_CONFIRM[current]}>{SUPPLIER_ACTION_LABEL[current]}</SubmitButton>
            <button type="button" className="inline-flex min-h-10 items-center rounded-xl bg-gray-50 px-3.5 text-sm font-semibold text-gray-800 ring-1 ring-gray-300" onClick={() => setWithReason(null)}>{t("Не нужно")}</button>
          </div>
        </ActionForm>
      )}
    </div>
  );
}

export type CourierOption = { id: string; name: string; active: number; me?: boolean };

// Единственный, кто может доставить (чаще всего сам поставщик-ИП), выбран сразу
const onlyOne = (couriers: CourierOption[]) => (couriers.length === 1 ? couriers[0].id : "");

// П2: принятый заказ сразу готов и уходит доставщику
export function ReadyAndAssignForm({ orderId, couriers, suggested }: { orderId: string; couriers: CourierOption[]; suggested: string | null }) {
  const t = useT();
  const [state, action, pending] = useActionState(readyAndAssignAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <div className="flex flex-wrap items-end gap-2">
        {couriers.length > 0 && (
          <Select name="courierId" defaultValue={suggested ?? onlyOne(couriers)} className="w-auto" aria-label={t("Доставщик")}>
            <option value="">{t("— без доставщика —")}</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>{c.me ? t("Я сам ({name})", { name: c.name }) : c.name} · {t("в работе {n}", { n: c.active })}{c.id === suggested ? ` · ${t("закреплён за районом")}` : ""}</option>
            ))}
          </Select>
        )}
        <SubmitButton pendingText="…" confirm="Заказ готов? Он уйдёт выбранному доставщику.">{t("Готов и назначить доставщика")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function AssignCourierForm({ orderId, couriers, current, suggested = null }: { orderId: string; couriers: CourierOption[]; current: string | null; suggested?: string | null }) {
  const t = useT();
  const [state, action, pending] = useActionState(assignCourierAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      {couriers.length === 0 ? (
        <p className="text-sm text-gray-500">{t("Некому доставлять. Добавьте доставщика или включите «Сам развожу заказы» в разделе «Доставка».")}</p>
      ) : (
        <>
          <Field label="Доставщик" name="courierId">
            <Select name="courierId" defaultValue={current ?? suggested ?? onlyOne(couriers)}>
              <option value="">{t("— не назначен —")}</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>{c.me ? t("Я сам ({name})", { name: c.name }) : c.name} · {t("в работе {n}", { n: c.active })}{c.id === suggested ? ` · ${t("закреплён за районом")}` : ""}</option>
              ))}
            </Select>
          </Field>
          <SubmitButton pendingText="Сохраняю…">{current ? "Сохранить" : "Назначить"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ForcedItemForm({ orderId, units }: { orderId: string; units: { id: string; label: string; available: string }[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(addForcedAction, initialFormState);
  const fe = state.fieldErrors ?? {};
  return (
    <ActionForm key={state.at ?? "f"} action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <Field label="Товар" name="unitId" error={fe.unitId}>
        <Select name="unitId" defaultValue={state.values?.unitId ?? ""}>
          <option value="">{t("— выберите —")}</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>{u.label} · {t("доступно {n}", { n: u.available })}</option>
          ))}
        </Select>
      </Field>
      <Field label="Количество" name="qty" error={fe.qty}>
        <Input name="qty" inputMode="decimal" defaultValue={state.values?.qty} className="w-32" />
      </Field>
      <SubmitButton variant="secondary" pendingText="Добавляю…">{t("Добавить как обязательную продажу")}</SubmitButton>
    </ActionForm>
  );
}

// Обязательная продажа: отправить добавленные позиции магазину на согласие или отозвать запрос
export function ForcedRequestForm({ orderId, pending: waiting }: { orderId: string; pending: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(forcedRequestAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-2">
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      {waiting ? (
        <SubmitButton name="op" value="withdraw" variant="secondary" pendingText="…" confirm="Отозвать запрос? Магазин больше не увидит его, а вы сможете изменить позиции.">
          {t("Отозвать запрос")}
        </SubmitButton>
      ) : (
        <SubmitButton name="op" value="send" pendingText="Отправляю…" confirm="Отправить магазину запрос на обязательную продажу? Заказ продолжится только после его согласия, а если магазин откажется — отменится.">
          {t("Отправить запрос магазину")}
        </SubmitButton>
      )}
    </ActionForm>
  );
}

export function CancelRequestDecisionForm({ orderId, reason }: { orderId: string; reason: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(cancelRequestDecisionAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <p className="text-sm">{t("Магазин просит отменить заказ в пути. Причина:")} <b>{reason}</b></p>
      <input type="hidden" name="orderId" value={orderId} />
      <Field label="Комментарий магазину" name="comment">
        <Input name="comment" />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="decision" value="approve" variant="danger" pendingText="…" confirm="Согласовать отмену? Заказ будет отменён.">{t("Согласовать отмену")}</SubmitButton>
        <SubmitButton name="decision" value="decline" variant="secondary" pendingText="…" confirm="Отказать в отмене? Доставка продолжится.">{t("Отказать, доставлять")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function ResolveProblemForm({ orderId, note }: { orderId: string; note: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(resolveProblemAction, initialFormState);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <p className="text-sm">{t("Доставщик сообщил о проблеме:")} <b>{note}</b></p>
      <input type="hidden" name="orderId" value={orderId} />
      <Field label="Комментарий (для отмены обязателен)" name="comment">
        <Input name="comment" defaultValue={state.values?.comment} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="resolution" value="continue" pendingText="…" confirm="Продолжить доставку?">{t("Продолжить доставку")}</SubmitButton>
        <SubmitButton name="resolution" value="back_to_ready" variant="secondary" pendingText="…" confirm="Вернуть заказ на склад? Он снова станет «Готов к доставке».">{t("Вернуть на склад")}</SubmitButton>
        <SubmitButton name="resolution" value="cancel" variant="danger" pendingText="…" confirm="Отменить заказ и освободить резерв?">{t("Отменить заказ")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CorrectionForm({ orderId, shopId }: { orderId?: string; shopId: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(orderCorrectionAction, initialFormState);
  const fe = state.fieldErrors ?? {};
  return (
    <ActionForm key={state.at ?? "c"} action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId ?? ""} />
      <input type="hidden" name="shopId" value={shopId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Сумма (+ увеличивает долг)" name="amount" error={fe.amount}>
          <Input name="amount" inputMode="decimal" placeholder="+200" defaultValue={state.values?.amount} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Основание" name="reason" error={fe.reason}>
            <Input name="reason" defaultValue={state.values?.reason} />
          </Field>
        </div>
      </div>
      <SubmitButton variant="secondary" pendingText="…" confirm="Записать корректирующую операцию? Исходные записи останутся в истории.">{t("Записать корректировку")}</SubmitButton>
    </ActionForm>
  );
}
