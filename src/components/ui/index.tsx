import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Tr } from "./tr";
import { tr } from "./tr-node";

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

const buttonVariants = {
  primary: "bg-brand-600 text-on-brand shadow-sm shadow-brand-700/20 hover:bg-brand-700 disabled:bg-brand-600/50 disabled:shadow-none",
  secondary: "bg-surface text-gray-900 ring-1 ring-gray-300 hover:bg-gray-50",
  danger: "bg-red-600 text-white hover:bg-red-600/85",
  // Удаление и отмена без крика: светло-красная кнопка с рамкой
  dangerSoft: "bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100",
  // Любая рабочая кнопка — с рамкой и фоном (половина пользователей старше 40–50 лет: текст без рамки не похож на кнопку)
  ghost: "bg-gray-50 text-gray-800 ring-1 ring-gray-300 hover:bg-gray-100",
};

type ButtonVariant = keyof typeof buttonVariants;

// Ссылка-действие, которая выглядит как кнопка: рамка и светлый фон (вместо голого текста)
export const actionLink =
  "inline-flex min-h-10 items-center justify-center gap-1 rounded-xl bg-brand-50 px-3.5 py-2 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100";
// Раскрывающийся блок «details»: заголовок-кнопка с рамкой и фоном
export const summaryButton =
  "flex min-h-11 cursor-pointer list-none items-center justify-center gap-1.5 rounded-xl bg-brand-50 px-4 text-sm font-semibold text-brand-800 ring-1 ring-brand-200";

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed min-h-11";

export function Button({
  variant = "primary",
  className,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button className={cn(buttonBase, buttonVariants[variant], className)} {...props}>{tr(children)}</button>;
}

export function ButtonLink({
  variant = "primary",
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={cn(buttonBase, buttonVariants[variant], className)} {...props}>{tr(children as ReactNode)}</Link>;
}

// Свои поля карточки (p-0, sm:p-2 …) заменяют стандартные, а не спорят с ними:
// cn классы не сливает, и в CSS p-4 стоит после p-0, поэтому «p-0» иначе не срабатывал.
export function Card({ className, ...props }: ComponentProps<"div">) {
  const own = className ?? "";
  const pad = /(^|\s)p-/.test(own) ? "" : "p-4";
  const smPad = /(^|\s)sm:p-/.test(own) ? "" : "sm:p-6";
  return <div className={cn("rounded-2xl bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.04),0_4px_14px_-4px_rgb(0_0_0/0.06)] ring-1 ring-gray-200/70", pad, smPad, className)} {...props} />;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3 sm:mb-6">
      <div>
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{tr(title)}</h1>
        {subtitle && <div className="mt-1 text-sm text-gray-500">{tr(subtitle)}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 max-sm:w-full">{actions}</div>}
    </div>
  );
}

/** Красная звёздочка обязательного поля */
export function RequiredMark() {
  return <span className="text-red-600" aria-hidden="true" data-required> *</span>;
}

export function Field({
  label,
  error,
  hint,
  required,
  children,
}: {
  label: string;
  name?: string;
  /** Пометить поле звёздочкой как обязательное */
  required?: boolean;
  error?: string[] | string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  const message = Array.isArray(error) ? error[0] : error;
  // Подсказка и ошибка вне <label>, чтобы не попадать в доступное имя поля
  return (
    <div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">{tr(label)}{required && <RequiredMark />}</span>
        {children}
      </label>
      {hint && !message && <span className="mt-1 block text-sm leading-snug text-gray-600">{tr(hint)}</span>}
      {message && <span className="mt-1 block text-xs text-red-600" role="alert">{tr(message)}</span>}
    </div>
  );
}

const inputBase =
  "block w-full rounded-xl border-0 bg-surface px-3 py-2.5 text-base text-gray-900 ring-1 ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-brand-500 focus:outline-none sm:text-sm";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input id={props.name} className={cn(inputBase, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea id={props.name} className={cn(inputBase, "min-h-24", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select id={props.name} className={cn(inputBase, className)} {...props} />;
}

const badgeColors = {
  gray: "bg-gray-100 text-gray-700",
  green: "bg-green-100 text-green-800",
  yellow: "bg-yellow-100 text-yellow-800",
  red: "bg-red-100 text-red-800",
  blue: "bg-brand-100 text-brand-700",
  // Цвета статусов заказа: у каждого шага свой (order-core.ts, ORDER_STATUS_COLOR)
  violet: "bg-violet-100 text-violet-800",
  indigo: "bg-indigo-100 text-indigo-800",
  amber: "bg-amber-100 text-amber-900",
  teal: "bg-teal-100 text-teal-800",
  cyan: "bg-cyan-100 text-cyan-800",
  sky: "bg-sky-100 text-sky-800",
  orange: "bg-orange-100 text-orange-800",
};

export function Badge({ color = "gray", children }: { color?: keyof typeof badgeColors; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", badgeColors[color])}>
      {tr(children)}
    </span>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error" | "success" | "warning"; children: ReactNode }) {
  const tones = {
    info: "bg-brand-50 text-brand-700 ring-brand-100",
    error: "bg-red-50 text-red-700 ring-red-200",
    success: "bg-green-50 text-green-800 ring-green-200",
    warning: "bg-yellow-50 text-yellow-800 ring-yellow-200",
  };
  return <div className={cn("animate-rise rounded-xl px-4 py-3 text-sm ring-1", tones[tone])}>{tr(children)}</div>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">{tr(children)}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-lg", className)} />;
}

// Пока страница грузится — её «силуэт»: заголовок и карточки с бегущим бликом, а не надпись
export function Spinner() {
  return (
    <div className="space-y-4 py-1" role="status" aria-busy="true">
      <span className="sr-only"><Tr>Загрузка…</Tr></span>
      <Skeleton className="h-7 w-2/5 rounded-xl" />
      <Skeleton className="h-4 w-1/4" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
      </div>
      <Skeleton className="h-28 rounded-2xl" />
      <Skeleton className="h-28 rounded-2xl" />
    </div>
  );
}

export function DefinitionList({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-gray-100">
      {items.map(([k, v]) => (
        <div key={k} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3 sm:gap-4">
          <dt className="text-sm text-gray-500"><Tr>{k}</Tr></dt>
          <dd className="text-sm text-gray-900 sm:col-span-2">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
