"use client";

import { ActionForm } from "@/components/ui/action-form";
import { useActionState, useState } from "react";
import { Alert, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { initialFormState } from "@/lib/forms";
import { addMemberAction, resetMemberPasswordAction, setDeliversAction } from "../actions";
import { useT } from "@/lib/i18n/client";

// Кнопка «+ Добавить…» вверху страницы; по нажатию раскрывается форма. После добавления форма
// остаётся открытой, чтобы был виден временный пароль нового сотрудника.
export function AddMemberPanel({ roles, title, startOpen }: { roles: [string, string][]; title: string; startOpen: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(startOpen);
  return (
    <div className="rounded-2xl bg-surface shadow-sm ring-1 ring-gray-200" data-testid="add-member">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`flex min-h-13 w-full items-center justify-center gap-2 px-4 py-3 text-[15px] font-semibold ${open ? "rounded-t-2xl bg-brand-50 text-brand-800 ring-1 ring-brand-200" : "rounded-2xl bg-brand-600 text-on-brand"}`}
      >
        {open ? t("Скрыть форму") : t(title)}
      </button>
      {open && (
        <div className="p-4">
          <AddMemberForm roles={roles} />
        </div>
      )}
    </div>
  );
}

export function AddMemberForm({ roles }: { roles: [string, string][] }) {
  const t = useT();
  const [state, action, pending] = useActionState(addMemberAction, initialFormState);
  return (
    <ActionForm key={state.at ?? "add"} action={action} pending={pending} className="space-y-3">
      <FormMessage state={state} />
      <Field label="Роль" name="role">
        <Select name="role" defaultValue={state.values?.role ?? roles[roles.length - 1][0]}>
          {roles.map(([v, l]) => (
            <option key={v} value={v}>{t(l)}</option>
          ))}
        </Select>
      </Field>
      <Field label="ФИО" name="fullName" error={state.fieldErrors?.fullName}>
        <Input name="fullName" defaultValue={state.ok ? "" : state.values?.fullName} required />
      </Field>
      <Field label="Телефон" name="phone" error={state.fieldErrors?.phone} hint="По этому номеру сотрудник будет входить">
        <Input name="phone" type="tel" inputMode="tel" defaultValue={state.ok ? "" : state.values?.phone} required />
      </Field>
      <SubmitButton>{t("Добавить")}</SubmitButton>
    </ActionForm>
  );
}

export function ResetPasswordButton({ memberId }: { memberId: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(resetMemberPasswordAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="min-w-0">
      <input type="hidden" name="memberId" value={memberId} />
      <SubmitButton variant="secondary" className="min-h-11 w-full px-2 text-sm" pendingText="Подождите…" confirm="Выдать новый временный пароль? Сотрудник выйдет на всех устройствах.">
        {t("Сбросить пароль")}
      </SubmitButton>
      {(state.message || state.error) && (
        <div className="mt-2">
          <Alert tone={state.error ? "error" : "success"}>{state.error ?? state.message}</Alert>
        </div>
      )}
    </ActionForm>
  );
}

// «Сам развожу заказы» у владельца или администратора
export function DeliversToggle({ memberId, delivers, className, big = false }: { memberId: string; delivers: boolean; className?: string; big?: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(setDeliversAction, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className={className ?? "contents"}>
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="delivers" value={delivers ? "0" : "1"} />
      {big ? (
        <SubmitButton variant={delivers ? "secondary" : "primary"} className="min-h-12 w-full text-[15px]">{delivers ? t("Не развожу сам") : t("Сам развожу заказы")}</SubmitButton>
      ) : (
        // Переключатель: сразу видно, включено или нет
        <SubmitButton
          variant="ghost"
          role="switch"
          aria-checked={delivers}
          pendingText="Подождите…"
          className={`min-h-11 w-full justify-between px-3.5 text-sm ${delivers ? "bg-brand-50 ring-brand-300" : ""}`}
          data-testid="delivers-toggle"
        >
          <span>{t("Сам развожу заказы")}</span>
          <span className="flex items-center gap-2">
            <span className={`text-xs font-semibold ${delivers ? "text-brand-700" : "text-gray-500"}`}>{delivers ? t("Включено") : t("Выключено")}</span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${delivers ? "bg-brand-600" : "bg-gray-300"}`} aria-hidden>
              <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${delivers ? "left-[22px]" : "left-0.5"}`} />
            </span>
          </span>
        </SubmitButton>
      )}
      {(state.error || (big && state.message)) && (
        <div className="w-full basis-full">
          <Alert tone={state.error ? "error" : "success"}>{state.error ?? state.message}</Alert>
        </div>
      )}
    </ActionForm>
  );
}
