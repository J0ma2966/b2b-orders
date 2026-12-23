import { Plus } from "lucide-react";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { TabButtons } from "@/components/ui/tab-buttons";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { formatQty } from "@/lib/catalog";
import { unitShort } from "@/lib/stock-view";
import { toggleBonusAction } from "./actions";
import { getT } from "@/lib/i18n/server";

// Акции: что действует сейчас и короткая формула «Купил 20 шт. → 2 шт. в подарок».
// Новая акция — на отдельном экране, кнопкой сверху.
export default async function BonusesPage({ searchParams }: PageProps<"/supplier/bonuses">) {
  const [t, ctx, sp] = await Promise.all([getT(), requireActiveSupplier(), searchParams]);
  const [promos, given] = await Promise.all([
    db.bonusPromotion.findMany({
      where: { supplierId: ctx.supplier.id },
      include: { triggerUnit: { include: { product: true } }, giftUnit: { include: { product: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.orderItem.groupBy({
      by: ["bonusPromotionId"],
      where: { kind: "BONUS", order: { supplierId: ctx.supplier.id, status: { notIn: ["DRAFT", "CANCELLED_BY_SHOP", "CANCELLED_BY_SUPPLIER", "REJECTED"] } } },
      _sum: { qty: true },
    }),
  ]);
  const givenBy = new Map(given.map((g) => [g.bonusPromotionId, g._sum.qty]));
  const now = new Date();
  const running = (p: (typeof promos)[number]) => p.isActive && p.startsAt <= now && p.endsAt >= now;
  const live = promos.filter(running);
  const rest = promos.filter((p) => !running(p));
  const tab = sp.tab === "off" ? "off" : "on";
  const list = tab === "on" ? live : rest;
  return (
    <>
      <PageHeader title="Акции и бонусы" subtitle={t("Подарок сам добавляется в заказ магазина — бесплатно, из того, что есть на складе")} />
      <ButtonLink href="/supplier/bonuses/new" className="mb-4 min-h-12 w-full gap-2 text-[15px]" data-testid="bonus-new">
        <Plus className="size-5" aria-hidden />
        {t("Новая акция")}
      </ButtonLink>
      <TabButtons
        testId="bonus-tabs"
        active={tab}
        tabs={[
          { key: "on", label: "Действуют сейчас", href: "/supplier/bonuses", count: live.length },
          { key: "off", label: "Выключены и прошлые", href: "/supplier/bonuses?tab=off", count: rest.length },
        ]}
      />
      {list.length === 0 ? (
        <EmptyState>{tab === "on" ? t("Сейчас акций нет. Нажмите «Новая акция»") : t("Здесь будут выключенные и закончившиеся акции")}</EmptyState>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {list.map((p) => {
            const on = running(p);
            const same = p.triggerUnit.productId === p.giftUnit.productId;
            return (
              <Card key={p.id} data-testid="bonus">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 font-semibold">{p.name}</div>
                  <span className="shrink-0 whitespace-nowrap">
                    <Badge color={on ? "green" : "gray"}>{on ? t("Действует") : p.isActive ? (p.endsAt < now ? t("Закончилась") : t("Ещё не началась")) : t("Выключена")}</Badge>
                  </span>
                </div>
                {/* Формула крупно: «Купил 20 шт. → 2 шт. в подарок» */}
                <div className="mt-3 rounded-xl bg-brand-50 px-3.5 py-2.5 text-brand-900 ring-1 ring-brand-200" data-testid="bonus-formula">
                  <div className="text-base font-bold tabular-nums">
                    {t(p.repeatable ? "За каждые {tq} {tu} → {gq} {gu} в подарок" : "Купил от {tq} {tu} → {gq} {gu} в подарок", {
                      tq: formatQty(p.triggerQty), tu: t(unitShort(p.triggerUnit)), gq: formatQty(p.giftQty), gu: t(unitShort(p.giftUnit)),
                    })}
                  </div>
                  <div className="mt-0.5 text-sm">
                    {same ? p.triggerUnit.product.name : t("{a} → {b}", { a: p.triggerUnit.product.name, b: p.giftUnit.product.name })}
                  </div>
                </div>
                <dl className="mt-3 space-y-1 text-sm">
                  <div className="flex justify-between gap-3"><dt className="text-gray-600">{t("Сроки")}</dt><dd className="text-right">{t("с {from} по {to}", { from: t.day(p.startsAt), to: t.day(p.endsAt) })}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-gray-600">{t("Уже подарено")}</dt><dd className="text-right font-semibold tabular-nums">{formatQty(givenBy.get(p.id) ?? 0)} {t(unitShort(p.giftUnit))}</dd></div>
                </dl>
                <form action={toggleBonusAction} className="mt-3">
                  <input type="hidden" name="id" value={p.id} />
                  <SubmitButton variant={p.isActive ? "secondary" : "primary"} className="min-h-11 w-full" pendingText="Сохраняем…" confirm={p.isActive ? "Выключить акцию? Подарки перестанут добавляться в новые заказы." : undefined}>
                    {p.isActive ? "Выключить" : "Включить"}
                  </SubmitButton>
                </form>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
