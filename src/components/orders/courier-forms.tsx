"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Alert, Button, Field, Input, Textarea, cn } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { formValues, initialFormState, type FormState } from "@/lib/forms";
import { PROBLEM_REASONS } from "@/lib/order-core";
import { distributePayment, requiredPayment, type CreditTerms } from "@/lib/finance-core";
import { confirmDeliveryAction, problemAction, startDeliveryAction } from "@/app/courier/actions";
import { QrScanner } from "./qr-scanner";
import { useT } from "@/lib/i18n/client";
import { PhotoInput } from "@/components/ui/photo-input";
import {
  announceQueue,
  browserStore,
  clearDraft,
  enqueue,
  formFields,
  isNetworkError,
  NO_NETWORK,
  QUEUE_EVENT,
  queuedFor,
  readDraft,
  removeQueued,
  saveDraft,
  warmPages,
  type QueuedAcceptance,
} from "@/lib/offline-queue";

// Без сети действие не дойдёт до сервера: говорим об этом, а не показываем сбой страницы
function offlineAware(action: (prev: FormState, fd: FormData) => Promise<FormState>) {
  return async (prev: FormState, fd: FormData): Promise<FormState> => {
    if (!navigator.onLine) return { error: NO_NETWORK, values: formValues(fd) };
    try {
      return (await action(prev, fd)) ?? prev;
    } catch (e) {
      if (isNetworkError(e, navigator.onLine)) return { error: NO_NETWORK, values: formValues(fd) };
      throw e;
    }
  };
}
const startDeliveryOffline = offlineAware(startDeliveryAction);
const problemOffline = offlineAware(problemAction);

export function StartDeliveryForm({ orderId }: { orderId: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(startDeliveryOffline, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="space-y-2">
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <SubmitButton className="min-h-14 w-full rounded-xl text-lg font-bold" pendingText="…" confirm="Выехали к магазину? Магазин получит уведомление.">{t("🚚 Выехал к магазину")}</SubmitButton>
    </ActionForm>
  );
}

export function ProblemForm({ orderId, allowNotDelivered }: { orderId: string; allowNotDelivered: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(problemOffline, initialFormState);
  const [open, setOpen] = useState(false);
  if (state.ok) return <FormMessage state={state} />;
  if (!open) {
    return (
      <button type="button" className="min-h-12 w-full rounded-xl text-sm font-semibold text-red-600 ring-1 ring-red-200 hover:bg-red-50" onClick={() => setOpen(true)}>
        {t("Проблема с доставкой")}
      </button>
    );
  }
  return (
    <ActionForm action={action} pending={pending} className="space-y-3 rounded-xl bg-red-50 p-4">
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-gray-700">{t("Что случилось")}</legend>
        <div className="grid gap-2">
          {(Object.keys(PROBLEM_REASONS) as (keyof typeof PROBLEM_REASONS)[]).map((r) => (
            <label key={r} className="cursor-pointer">
              <input type="radio" name="reason" value={r} defaultChecked={state.values?.reason === r} className="peer sr-only" />
              <span className="flex min-h-11 items-center rounded-xl bg-surface px-3 text-sm font-medium ring-1 ring-gray-200 peer-checked:bg-red-600 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-red-500">
                {t(PROBLEM_REASONS[r])}
              </span>
            </label>
          ))}
        </div>
        {state.fieldErrors?.reason && <p className="mt-1 text-sm text-red-600">{t(state.fieldErrors.reason[0])}</p>}
      </fieldset>
      <Field label="Пояснение" name="note" error={state.fieldErrors?.note} hint="Обязательно для «Другое»">
        <Textarea name="note" defaultValue={state.values?.note} placeholder={t("Например: не отвечают по телефону")} />
      </Field>
      <PhotoInput name="photos" label="Фото" error={state.fieldErrors?.photos} hint="До 3 фото: закрытая дверь, вывеска" max={3} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="secondary" name="kind" value="problem" pendingText="…" confirm="Сообщить поставщику о проблеме?">{t("Сообщить поставщику")}</SubmitButton>
        {allowNotDelivered && (
          <SubmitButton variant="danger" name="kind" value="not_delivered" pendingText="…" confirm="Отметить заказ как недоставленный? Товар вернётся на склад.">
            {t("Не доставлен")}
          </SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}

export type AcceptItem = { id: string; name: string; unitLabel: string; kind: "REGULAR" | "FORCED" | "BONUS"; qty: number; price: number; step: string };

export function AcceptanceForm({ orderId, userId, title, items, balanceBefore, terms }: { orderId: string; userId: string; title: string; items: AcceptItem[]; balanceBefore: number; terms: CreditTerms }) {
  const t = useT();
  // Д4: без сети приёмка сохраняется на телефоне, OfflineSync отправит её, когда связь вернётся
  const [queued, setQueued] = useState<QueuedAcceptance | null>(null);
  const [editing, setEditing] = useState(false);
  const submit = useCallback(
    async (prev: FormState, fd: FormData): Promise<FormState> => {
      const store = browserStore();
      const keep = (): FormState => {
        if (!store) return { error: "Нет сети, а сохранить приёмку на телефоне не удалось. Попробуйте ещё раз, когда появится связь", values: formValues(fd) };
        setQueued(enqueue(store, { userId, orderId, title, fields: formFields(fd) }));
        setEditing(false);
        clearDraft(store, orderId);
        announceQueue();
        return {};
      };
      if (!navigator.onLine) return keep();
      try {
        const r = (await confirmDeliveryAction(prev, fd)) ?? prev;
        if (r.ok && store) {
          clearDraft(store, orderId);
          const q = queuedFor(store, userId, orderId);
          if (q) removeQueued(store, q.id);
          announceQueue();
          warmPages([`/courier/orders/${orderId}`, "/courier"], { force: true });
        }
        return r;
      } catch (e) {
        if (isNetworkError(e, navigator.onLine)) return keep();
        throw e;
      }
    },
    [userId, orderId, title],
  );
  const [state, action, pending] = useActionState(submit, initialFormState);
  const [accepted, setAccepted] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [i.id, i.qty])));
  const [received, setReceived] = useState<string>("");
  const [qr, setQr] = useState("");
  const [scanning, setScanning] = useState(false);
  const onScan = useCallback((text: string) => {
    setQr(text);
    setScanning(false);
  }, []);

  // Введённое не теряется, если страницу закрыли или телефон перезагрузился
  const [restored, setRestored] = useState<{ round: number; values: Record<string, string> } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const itemsRef = useRef(items);
  useEffect(() => {
    const items = itemsRef.current;
    const store = browserStore();
    if (!store) return;
    const load = () => {
      const q = queuedFor(store, userId, orderId);
      setQueued(q);
      const fields = q?.fields ?? readDraft(store, orderId);
      if (!fields) return;
      const values = Object.fromEntries(fields);
      setRestored((r) => ({ round: (r?.round ?? 0) + 1, values }));
      setAccepted(Object.fromEntries(items.map((i) => [i.id, Number(values[`accepted_${i.id}`] ?? i.qty) || 0])));
      setReceived(values.received ?? "");
      setQr(values.qr ?? "");
    };
    load();
    const onQueue = () => setQueued(queuedFor(store, userId, orderId));
    window.addEventListener(QUEUE_EVENT, onQueue);
    return () => window.removeEventListener(QUEUE_EVENT, onQueue);
  }, [userId, orderId]);
  const saveNow = useCallback(() => {
    const store = browserStore();
    if (store && formRef.current) saveDraft(store, orderId, formFields(new FormData(formRef.current)));
  }, [orderId]);
  useEffect(() => {
    if (qr) saveNow();
  }, [qr, saveNow]);
  const values = state.values ?? restored?.values;
  const shown: FormState = state.error ? state : queued?.error ? { error: queued.error } : state;

  const total = useMemo(
    () => Math.round(items.reduce((s, i) => s + (i.kind === "BONUS" ? 0 : i.price * (accepted[i.id] ?? 0)), 0) * 100) / 100,
    [items, accepted],
  );
  const toCollect = Math.max(0, total + balanceBefore);
  // Л1, Л3: меньше этой суммы приёмка не пройдёт — долг выйдет за лимит или долг просрочен
  const minimum = requiredPayment(terms, balanceBefore, total);
  const receivedNum = received === "" ? NaN : Number(received.replace(/\s/g, "").replace(",", "."));
  const dist = Number.isFinite(receivedNum) ? distributePayment(total, receivedNum, balanceBefore) : null;

  if (state.ok) return <FormMessage state={state} />;
  if (queued && !queued.error && !editing) {
    return (
      <section className="space-y-3 rounded-2xl bg-surface p-4 ring-1 ring-gray-200">
        <p className="font-semibold">{t("Нет сети. Приёмка сохранена на телефоне и отправится, когда появится связь")}</p>
        <Button type="button" variant="secondary" className="min-h-12 w-full rounded-xl" onClick={() => setEditing(true)}>
          {t("Исправить приёмку")}
        </Button>
      </section>
    );
  }
  return (
    <ActionForm ref={formRef} key={restored?.round ?? 0} action={action} pending={pending} className="space-y-4" onChange={saveNow}>
      <input type="hidden" name="orderId" value={orderId} />

      <Step n={1} title={t("Проверьте товар")}>
        <p className="mb-3 text-sm text-gray-500">{t("Если магазин принял не всё, исправьте количество в поле «Принято».")}</p>
        <div className="space-y-2">
          {items.map((i) => (
            <div key={i.id} className="rounded-xl bg-gray-50 p-3">
              <input type="hidden" name="itemId" value={i.id} />
              <div className="font-medium">
                {i.name}
                {i.kind !== "REGULAR" && <span className={cn("ml-1 rounded px-1.5 py-0.5 text-xs font-semibold", i.kind === "BONUS" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700")}>{i.kind === "BONUS" ? t("бонус") : t("обязательная продажа")}</span>}
              </div>
              <div className="text-sm text-gray-500">{t("заказано {qty} {unit}", { qty: i.qty, unit: t(i.unitLabel) })}</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Field label="Доставлено" name={`delivered_${i.id}`}>
                  <Input className="text-lg font-semibold" name={`delivered_${i.id}`} type="number" inputMode="decimal" min="0" max={i.qty} step={i.step} defaultValue={values?.[`delivered_${i.id}`] ?? String(i.qty)} />
                </Field>
                <Field label="Принято" name={`accepted_${i.id}`}>
                  <Input
                    className="text-lg font-semibold"
                    name={`accepted_${i.id}`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={i.qty}
                    step={i.step}
                    defaultValue={values?.[`accepted_${i.id}`] ?? String(i.qty)}
                    onChange={(e) => setAccepted((a) => ({ ...a, [i.id]: Number(e.target.value) || 0 }))}
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>
      </Step>

      <Step n={2} title={t("Получите оплату")}>
        <div className="space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-gray-500">{t("Сумма по принятому")}</span><b className="tabular-nums">{t.money(total)}</b></div>
          {balanceBefore > 0 && <div className="flex justify-between"><span className="text-gray-500">{t("Прежний долг магазина")}</span><b className="tabular-nums">{t.money(balanceBefore)}</b></div>}
          {balanceBefore < 0 && <div className="flex justify-between"><span className="text-gray-500">{t("Переплата магазина")}</span><b className="tabular-nums">{t.money(-balanceBefore)}</b></div>}
        </div>
        <div className="mt-3 flex items-baseline justify-between rounded-xl bg-brand-50 px-4 py-3">
          <span className="font-medium">{t("Всего к получению")}</span>
          <span className="text-2xl font-bold text-brand-700 tabular-nums">{t.money(toCollect)}</span>
        </div>
        {minimum < toCollect && (
          <div className="mt-2 flex items-baseline justify-between rounded-xl bg-gray-50 px-4 py-2 text-sm">
            <span>{minimum > 0 ? t("Получить не меньше") : t("Можно в долг всю сумму")}</span>
            {minimum > 0 && <b className="tabular-nums">{t.money(minimum)}</b>}
          </div>
        )}
        {terms.overdue && <p className="mt-2 text-sm text-red-600">{t("У магазина просрочен долг: в долг отдавать нельзя")}</p>}
        <div className="mt-3 space-y-3">
          <Field label="Получено, сум" name="received">
            <Input className="text-xl font-bold" name="received" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} placeholder={String(total)} required />
          </Field>
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-gray-700">{t("Способ оплаты")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {(["CASH", "CARD", "TRANSFER"] as const).map((m) => (
                <label key={m} className="cursor-pointer">
                  <input type="radio" name="method" value={m} defaultChecked={(values?.method ?? "CASH") === m} className="peer sr-only" />
                  <span className="flex min-h-12 items-center justify-center rounded-xl bg-gray-100 px-2 text-center text-sm font-semibold peer-checked:bg-brand-600 peer-checked:text-on-brand peer-focus-visible:outline-2 peer-focus-visible:outline-brand-500">
                    {t(METHOD_LABEL[m])}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {dist && (
            <p className="text-sm text-gray-500">
              {t("В оплату заказа {sum}", { sum: t.money(dist.toOrder) })}
              {dist.toDebt > 0 && `, ${t("погашение долга {sum}", { sum: t.money(dist.toDebt) })}`}
              {dist.overpaid > 0 && `, ${t("переплата {sum}", { sum: t.money(dist.overpaid) })}`}
              {dist.orderDebt > 0 && `, ${t("долг по заказу {sum}", { sum: t.money(dist.orderDebt) })}`}
            </p>
          )}
        </div>
      </Step>

      <Step n={3} title={t("Отсканируйте QR магазина")}>
        <p className="mb-3 text-sm text-gray-500">{t("Магазин нажимает «Подтвердить получение» и показывает QR")}</p>
        {scanning ? (
          <QrScanner onScan={onScan} onClose={() => setScanning(false)} />
        ) : (
          <Button type="button" variant="secondary" className="min-h-14 w-full rounded-xl text-base font-bold" onClick={() => setScanning(true)}>
            {t("📷 Сканировать QR")}
          </Button>
        )}
        <div className="mt-3">
          <Field label="QR магазина" name="qr" hint="Или введите код, который написан под QR">
            <Input className="text-center font-mono text-lg tracking-widest uppercase" name="qr" value={qr} onChange={(e) => setQr(e.target.value)} placeholder={t("Код под QR")} autoComplete="off" />
          </Field>
        </div>
      </Step>

      {/* Предупреждения и ответ сервера — рядом с кнопкой: наверху длинной формы их не видно */}
      <div className="space-y-2" data-testid="accept-warnings">
        {!terms.creditAllowed && minimum > 0 && <Alert tone="warning">{t("Магазину не разрешена работа в долг: нужно получить всю сумму")} — <b className="tabular-nums">{t.money(minimum)}</b></Alert>}
        {terms.creditAllowed && terms.overdue && minimum > 0 && <Alert tone="warning">{t("У магазина просрочен долг: в долг отдавать нельзя")} — <b className="tabular-nums">{t.money(minimum)}</b></Alert>}
        {Number.isFinite(receivedNum) && receivedNum < minimum && <Alert tone="error">{t("Получено меньше, чем нужно: не хватает {sum}", { sum: t.money(Math.round((minimum - receivedNum) * 100) / 100) })}</Alert>}
        <FormMessage state={shown} />
      </div>
      <SubmitButton className="min-h-14 w-full rounded-xl text-lg font-bold" pendingText="Подтверждаю…" confirm="Подтвердить получение? Суммы и количество проверены?">{t("Подтвердить получение")}</SubmitButton>
    </ActionForm>
  );
}

const METHOD_LABEL = { CASH: "Наличные", CARD: "Банковская карта", TRANSFER: "Безналичный" } as const;

// Шаг приёмки: доставщик идёт по ним сверху вниз
function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface p-4 ring-1 ring-gray-200">
      <h2 className="mb-3 flex items-center gap-2.5 text-lg font-bold">
        <span className="grid size-7 place-items-center rounded-full bg-brand-600 text-sm text-on-brand" aria-hidden>{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}
