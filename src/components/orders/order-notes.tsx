import { ItemPhoto } from "./item-photo";
import { fileUrl } from "@/lib/storage-url";
import type { ReactNode } from "react";
import { MessageSquareText, TriangleAlert } from "lucide-react";
import { cn } from "@/components/ui";
import { formatQty } from "@/lib/catalog";
import { lineTotal, type ForcedState } from "@/lib/order-core";
import { getT } from "@/lib/i18n/server";
import type { OrderItemKind } from "@/generated/prisma/enums";

// Комментарий магазина к заказу: наверху карточки заказа, чтобы его прочли до того, как принять или везти.
// Спокойный блок: цветная полоса слева, значок и подпись — заметно, но без «крика».
export async function OrderComment({ text, label = "Комментарий магазина", className }: { text: string | null | undefined; label?: string; className?: string }) {
  if (!text?.trim()) return null;
  const t = await getT();
  return (
    <aside data-testid="order-comment" className={cn("flex gap-3 rounded-2xl border-l-4 border-yellow-700 bg-yellow-50 py-3 pr-4 pl-3.5", className)}>
      <MessageSquareText className="mt-0.5 size-5 shrink-0 text-yellow-700" strokeWidth={2} aria-hidden />
      <div className="min-w-0">
        <div className="text-xs font-semibold tracking-wide text-yellow-800 uppercase">{t(label)}</div>
        <p className="mt-0.5 text-[15px] leading-snug font-medium break-words whitespace-pre-line text-ink">{text}</p>
      </div>
    </aside>
  );
}

type ForcedItem = { kind: OrderItemKind; productName: string; unitLabel: string; qty: { toString(): string }; price: { toString(): string }; confirmedAt?: Date | null; productUnit?: { product: { photoPaths: string[] } } | null };

// В заказе есть обязательная продажа: что добавил поставщик, на какую сумму и согласился ли магазин.
// state: draft — поставщик ещё не отправил запрос, pending — запрос у магазина, none — всё согласовано.
export async function ForcedNotice({
  items,
  viewer,
  state = "none",
  requestedAt,
  className,
  children,
}: {
  items: ForcedItem[];
  viewer: "shop" | "supplier" | "courier";
  state?: ForcedState;
  requestedAt?: Date | null;
  className?: string;
  children?: ReactNode;
}) {
  const forced = items.filter((i) => i.kind === "FORCED");
  if (forced.length === 0) return null;
  const t = await getT();
  const waiting = forced.filter((i) => !i.confirmedAt && i.confirmedAt !== undefined);
  const sum = forced.reduce((s, i) => s + lineTotal(Number(i.price), Number(i.qty)), 0);
  const text =
    state === "pending"
      ? viewer === "shop"
        ? "Поставщик просит добавить к заказу товары на {sum}. Согласитесь, чтобы заказ пошёл дальше. Если отклоните, заказ отменится целиком."
        : "Запрос отправлен магазину {date}. Заказ продолжится, когда магазин согласится. Если откажется, заказ отменится."
      : state === "draft"
        ? viewer === "shop"
          ? "Поставщик готовит предложение добавить товары на {sum}. Когда он отправит запрос, вы сможете согласиться или отказаться."
          : "Товары на {sum} добавлены, но магазин о них ещё не знает. Отправьте ему запрос: заказ продолжится после его согласия."
        : viewer === "shop"
          ? "Вы согласились добавить к заказу товары на {sum}:"
          : "В заказ добавлены товары сверх заказа магазина на {sum}:";
  return (
    <aside data-testid="forced-notice" data-state={state} className={cn("flex gap-3 rounded-2xl border-l-4 py-3 pr-4 pl-3.5", state === "none" ? "border-red-600 bg-red-50" : "border-amber-500 bg-amber-50", className)}>
      <TriangleAlert className={cn("mt-0.5 size-5 shrink-0", state === "none" ? "text-red-600" : "text-amber-600")} strokeWidth={2} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className={cn("text-xs font-semibold tracking-wide uppercase", state === "none" ? "text-red-700" : "text-amber-800")}>
          {t(state === "pending" ? (viewer === "shop" ? "Обязательная продажа: нужен ваш ответ" : "Обязательная продажа: ждём магазин") : "Обязательная продажа")}
        </div>
        <p className="mt-0.5 text-sm leading-snug text-ink">{t(text, { sum: t.money(sum), date: requestedAt ? t.dateTime(requestedAt) : "" })}</p>
        <ul className="mt-2 space-y-2 text-sm font-medium text-ink">
          {forced.map((i, n) => (
            <li key={n} className="flex items-center gap-2.5">
              <ItemPhoto src={fileUrl(i.productUnit?.product.photoPaths[0])} name={i.productName} className="size-12" />
              <span className="min-w-0 flex-1 break-words">
                {i.productName} — {formatQty(i.qty)} {t(i.unitLabel)}, {t.money(lineTotal(Number(i.price), Number(i.qty)))}
                {state !== "none" && waiting.includes(i) && <span className="ml-1 text-xs font-semibold text-amber-700">· {t("ждёт согласия")}</span>}
              </span>
            </li>
          ))}
        </ul>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </aside>
  );
}

// Пометки в строке списка заказов: есть комментарий, есть обязательная продажа
// waiting — по обязательной продаже ждём ответа магазина
export async function OrderFlags({ comment, forced, waiting, className }: { comment?: string | null; forced?: boolean; waiting?: boolean; className?: string }) {
  if (!comment?.trim() && !forced) return null;
  const t = await getT();
  return (
    <div className={cn("mt-1 flex min-w-0 flex-wrap items-center gap-1.5", className)} data-testid="order-flags">
      {forced && (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-red-200">
          <TriangleAlert className="size-3.5" strokeWidth={2.2} aria-hidden />
          {t("Обязательная продажа")}
        </span>
      )}
      {forced && waiting && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200" data-testid="order-forced-waiting">
          {t("ждёт ответа магазина")}
        </span>
      )}
      {comment?.trim() && (
        <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full bg-yellow-50 px-2 py-0.5 text-xs font-medium text-yellow-800 ring-1 ring-yellow-200">
          <MessageSquareText className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
          <span className="truncate">{comment.trim()}</span>
        </span>
      )}
    </div>
  );
}
