import Link from "next/link";
import type { ReactNode } from "react";
import { Phone } from "lucide-react";
import { Card, cn } from "@/components/ui";
import {
  ACT_TITLE,
  METHOD_WORD,
  dayStart,
  ymd,
  type Act,
  type ActPeriod,
  type ActRow,
} from "@/lib/act";
import { formatPhone } from "@/lib/phone";
import type { T } from "@/lib/i18n/core";

// Акт сверки на телефоне — общий для поставщика и магазина: сколько должны сейчас, период тремя
// кнопками, итог словами, операции карточками по дням. side — чьими глазами («должен» / «вы должны»).
const WORDS = {
  supplier: {
    now: "Должен сейчас",
    took: "Взял товара ({n})",
    paid: "Заплатил ({n})",
    owes: "Должен на {date}",
    prepay: "Предоплата у вас",
  },
  shop: {
    now: "Вы должны сейчас",
    took: "Взяли товара ({n})",
    paid: "Оплатили ({n})",
    owes: "Вы должны на {date}",
    prepay: "Ваша предоплата",
  },
} as const;

export function ActView({
  t,
  act,
  side,
  name,
  phone,
  period,
  fromStr,
  toStr,
  base,
  orderHref,
  children,
}: {
  t: T;
  act: Act;
  side: "supplier" | "shop";
  name: string;
  phone: string;
  period: ActPeriod;
  fromStr: string;
  toStr: string;
  base: string;
  orderHref?: (id: string) => string;
  children?: ReactNode;
}) {
  const w = WORDS[side];
  const at = (s: string) => t.day(dayStart(s));
  const range =
    fromStr === toStr
      ? at(fromStr)
      : t("с {from} по {to}", { from: at(fromStr), to: at(toStr) });
  const q = `period=custom&from=${fromStr}&to=${toStr}`;
  const days = new Map<string, ActRow[]>();
  for (const e of [...act.rows].reverse()) {
    const k = ymd(e.occurredAt);
    days.set(k, [...(days.get(k) ?? []), e]);
  }
  const owes = act.balanceNow;
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-semibold">{t("Акт сверки")}</h1>
      <Card data-testid="act-shop">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-semibold">{name}</div>
            <div className="text-sm text-gray-600">{formatPhone(phone)}</div>
          </div>
          <a
            href={`tel:${phone}`}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface ring-1 ring-gray-300"
            aria-label={t("Позвонить")}
          >
            <Phone className="size-5 text-gray-700" aria-hidden />
          </a>
        </div>
        <div
          className={cn(
            "mt-3 flex items-baseline justify-between gap-3 rounded-xl px-3.5 py-3 ring-1",
            owes > 0
              ? "bg-red-50 text-red-700 ring-red-200"
              : "bg-emerald-50 text-emerald-800 ring-emerald-200",
          )}
          data-testid="act-now"
        >
          <span className="min-w-0 text-sm font-medium">
            {owes > 0
              ? t(w.now)
              : owes < 0
                ? t(w.prepay)
                : t("Долга нет")}
          </span>
          <b className="shrink-0 text-xl whitespace-nowrap tabular-nums">
            {t.money(Math.abs(owes))}
          </b>
        </div>
      </Card>

      {/* Период: три крупные кнопки, свои даты — по третьей */}
      <div className="space-y-2" data-testid="act-period">
        <div className="grid grid-cols-3 gap-2">
          {(["month", "prev"] as const).map((p) => (
            <Link
              key={p}
              href={`${base}?period=${p}`}
              aria-current={period === p ? "page" : undefined}
              className={cn(
                "flex min-h-12 items-center justify-center rounded-xl px-1 text-center text-sm leading-tight font-semibold ring-1",
                period === p
                  ? "bg-brand-600 text-on-brand ring-brand-600"
                  : "bg-surface text-gray-800 ring-gray-300",
              )}
            >
              {t(p === "month" ? "Этот месяц" : "Прошлый месяц")}
            </Link>
          ))}
          <Link
            href={`${base}?${q}#dates`}
            aria-current={period === "custom" ? "page" : undefined}
            className={cn(
              "flex min-h-12 items-center justify-center rounded-xl px-1 text-center text-sm leading-tight font-semibold ring-1",
              period === "custom"
                ? "bg-brand-600 text-on-brand ring-brand-600"
                : "bg-surface text-gray-800 ring-gray-300",
            )}
          >
            {t("Свой период")}
          </Link>
        </div>
        {period === "custom" && (
          <form
            action={base}
            id="dates"
            className="grid gap-3 rounded-2xl bg-surface p-4 ring-1 ring-gray-200"
          >
            <input type="hidden" name="period" value="custom" />
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">
                {t("С какого дня")}
              </span>
              <input
                type="date"
                name="from"
                defaultValue={fromStr}
                className="block w-full rounded-xl bg-surface px-3 py-3 text-base ring-1 ring-gray-300"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">
                {t("По какой день")}
              </span>
              <input
                type="date"
                name="to"
                defaultValue={toStr}
                className="block w-full rounded-xl bg-surface px-3 py-3 text-base ring-1 ring-gray-300"
              />
            </label>
            <button className="min-h-12 rounded-xl bg-brand-600 text-[15px] font-semibold text-on-brand">
              {t("Показать")}
            </button>
          </form>
        )}
        <div className="rounded-xl bg-brand-50 px-3 py-2 text-center text-sm font-semibold text-brand-800 ring-1 ring-brand-200">
          {range}
        </div>
      </div>

      {/* Итог простыми словами: было → взял → заплатил → должен */}
      <Card data-testid="act-total">
        <h2 className="mb-2 text-base font-semibold">{t("Итог")}</h2>
        <dl className="text-[15px]">
          <Line
            label={t("Было на {date}", { date: at(fromStr) })}
            value={t.money(act.opening)}
          />
          <Line
            label={t(w.took, {
              n: `${act.took.n} ${t.plural(act.took.n, "заказ", "заказа", "заказов")}`,
            })}
            value={`+ ${t.money(act.took.sum)}`}
          />
          <Line
            label={t(w.paid, {
              n: `${act.paid.n} ${t.plural(act.paid.n, "оплата", "оплаты", "оплат")}`,
            })}
            value={`− ${t.money(act.paid.sum)}`}
            tone="text-emerald-700"
          />
          {act.corrected.n > 0 && (
            <Line
              label={t("Корректировки")}
              value={`${act.corrected.sum < 0 ? "−" : "+"} ${t.money(Math.abs(act.corrected.sum))}`}
            />
          )}
        </dl>
        <div
          className={cn(
            "mt-2 border-t border-dashed border-gray-300 pt-3",
            act.closing > 0 ? "text-red-700" : "text-emerald-800",
          )}
          data-testid="act-closing"
        >
          <span className="block font-semibold">
            {act.closing < 0
              ? t("Предоплата на {date}", { date: at(toStr) })
              : t(w.owes, { date: at(toStr) })}
          </span>
          <b className="block text-2xl whitespace-nowrap tabular-nums">
            {t.money(Math.abs(act.closing))}
          </b>
        </div>
      </Card>

      <section data-testid="act-ops">
        <h2 className="mb-2 px-1 text-base font-semibold">{t("Операции")}</h2>
        {days.size === 0 ? (
          <Card className="text-center text-sm text-gray-600">
            {t("За этот период операций не было")}
          </Card>
        ) : (
          <div className="space-y-3">
            {[...days].map(([day, list]) => (
              <div key={day}>
                <div className="mb-1.5 px-1 text-sm font-semibold text-gray-600">
                  {t.day(dayStart(day))}
                </div>
                <Card className="p-0 sm:p-0">
                  <ul className="divide-y divide-gray-100">
                    {list.map((e) => (
                      <Op
                        key={e.id}
                        e={e}
                        t={t}
                        href={
                          e.orderId && orderHref
                            ? orderHref(e.orderId)
                            : undefined
                        }
                      />
                    ))}
                  </ul>
                </Card>
              </div>
            ))}
          </div>
        )}
      </section>

      {children}
    </div>
  );
}

function Line({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="min-w-0 text-gray-700">{label}</dt>
      <dd
        className={cn(
          "shrink-0 font-semibold whitespace-nowrap tabular-nums",
          tone,
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function Op({ e, t, href }: { e: ActRow; t: T; href?: string }) {
  const sub = [
    e.type === "ORDER_PAYMENT" && e.orderNumber
      ? t("за заказ №{n}", { n: e.orderNumber })
      : null,
    e.type === "ORDER_CHARGE" && e.courier
      ? t("доставил {name}", { name: t.person(e.courier) })
      : null,
    e.method ? t(METHOD_WORD[e.method]) : null,
    // Комментарий «Погашение долга» повторяет название — не показываем
    e.comment && !e.orderId && !/^погашение долга$/i.test(e.comment.trim())
      ? e.comment
      : null,
  ].filter(Boolean);
  const inner = (
    <>
      <span className="min-w-0">
        <span className="block font-medium">
          {t(ACT_TITLE[e.type], { n: e.orderNumber ?? "" })}
        </span>
        {sub.length > 0 && (
          <span className="block text-sm text-gray-600">{sub.join(" · ")}</span>
        )}
      </span>
      <b
        className={cn(
          "shrink-0 text-base whitespace-nowrap tabular-nums",
          e.amount < 0 ? "text-emerald-700" : "text-gray-900",
        )}
      >
        {e.amount < 0 ? "− " : "+ "}
        {t.money(Math.abs(e.amount))}
      </b>
    </>
  );
  const cls = "flex items-center justify-between gap-3 px-4 py-3";
  return (
    <li>
      {href ? (
        <Link href={href} className={cn(cls, "hover:bg-gray-50")}>
          {inner}
        </Link>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  );
}
