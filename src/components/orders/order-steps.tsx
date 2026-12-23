import { Check } from "lucide-react";
import type { OrderStatus } from "@/generated/prisma/enums";
import { cn } from "@/components/ui";
import type { T } from "@/lib/i18n/core";

// Путь заказа точками: Новый → Принят → Сборка → Готов → В пути → Получен. Отменённые — без точек.
export const ORDER_STEPS = ["Новый", "Принят", "Сборка", "Готов", "В пути", "Получен"] as const;

export function orderStep(status: OrderStatus): number {
  switch (status) {
    case "PLACED":
      return 0;
    case "ACCEPTED":
      return 1;
    case "ASSEMBLING":
      return 2;
    case "READY":
    case "ASSIGNED":
      return 3;
    case "IN_TRANSIT":
    case "DELIVERY_PROBLEM":
    case "NEEDS_CONFIRMATION":
    case "DELIVERED":
      return 4;
    case "COMPLETED":
    case "PARTIALLY_ACCEPTED":
      return 5;
    default:
      return -1;
  }
}

// Что сделать дальше — заголовок карточки «Следующий шаг»
export function nextStepTitle(status: OrderStatus, held: boolean): string {
  if (held) return "Ждём ответа магазина по обязательной продаже";
  switch (status) {
    case "PLACED":
      return "Следующий шаг: принять заказ";
    case "ACCEPTED":
      return "Следующий шаг: начать сборку";
    case "ASSEMBLING":
      return "Следующий шаг: отметить, что заказ готов";
    case "READY":
      return "Следующий шаг: назначить доставщика";
    case "ASSIGNED":
      return "Доставщик назначен, ждём выезда";
    case "IN_TRANSIT":
      return "Заказ в пути";
    case "DELIVERY_PROBLEM":
      return "Проблема доставки: решите, что делать";
    case "NEEDS_CONFIRMATION":
      return "Магазин просит отменить заказ";
    case "COMPLETED":
    case "PARTIALLY_ACCEPTED":
      return "Заказ получен магазином";
    default:
      return "Заказ закрыт";
  }
}

export function OrderSteps({ status, t }: { status: OrderStatus; t: T }) {
  const at = orderStep(status);
  if (at < 0) return null;
  const problem = status === "DELIVERY_PROBLEM" || status === "NEEDS_CONFIRMATION";
  return (
    <ol className="flex items-start" data-testid="order-steps">
      {ORDER_STEPS.map((label, i) => {
        const done = i < at || (i === at && at === ORDER_STEPS.length - 1);
        const now = i === at && !done;
        return (
          <li key={label} className="flex flex-1 flex-col items-center gap-1 text-center" aria-current={now ? "step" : undefined}>
            <div className="flex w-full items-center">
              <span className={cn("h-0.5 flex-1", i === 0 ? "bg-transparent" : i <= at ? "bg-brand-600" : "bg-gray-200")} />
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold",
                  done ? "bg-brand-600 text-white" : now ? (problem ? "bg-red-600 text-white ring-4 ring-red-100" : "bg-brand-600 text-white ring-4 ring-brand-100") : "bg-gray-200 text-gray-500",
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cn("h-0.5 flex-1", i === ORDER_STEPS.length - 1 ? "bg-transparent" : i < at ? "bg-brand-600" : "bg-gray-200")} />
            </div>
            <span className={cn("text-[11px] leading-tight", now || done ? "font-semibold text-gray-800" : "text-gray-400")}>{t(label)}</span>
          </li>
        );
      })}
    </ol>
  );
}
