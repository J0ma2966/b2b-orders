import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, ButtonLink, Card, PageHeader, actionLink } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { CrumbName } from "@/components/shell/crumb-name";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { dealersOverview } from "@/lib/dealers";
import { DEBT_OWNER, dealerPrice } from "@/lib/dealer-core";
import { unitName } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { MarkupForm } from "../forms";
import { removeDealerAction } from "../actions";

// Карточка дилера: деньги, наценка и его цены рядом с ценами завода, магазины по месяцам
export default async function DealerPage({ params }: PageProps<"/supplier/dealers/[id]">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { id } = await params;
  const { mode, dealers } = await dealersOverview(ctx.supplier.id, ctx.supplier.dealerDebt);
  const d = dealers.find((x) => x.id === id);
  if (!d) notFound();
  const units = await db.productUnit.findMany({
    where: { isActive: true, price: { not: null }, product: { supplierId: ctx.supplier.id, archivedAt: null, isAvailable: true } },
    include: { product: { select: { name: true } } },
    orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }],
    take: 20,
  });
  return (
    <>
      <CrumbName name={d.name} />
      <PageHeader
        title={t.person(d.name)}
        subtitle={`${d.phone} · ${d.districts.length ? d.districts.join(", ") : t("районы не заданы")}`}
        actions={<ButtonLink href={`/supplier/reports?tab=deliveries&courier=${d.userId}&all=1`} variant="secondary">{t("История заказов")}</ButtonLink>}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card data-testid="dealer-money">
          <h2 className="font-semibold">{t("Деньги дилера")}</h2>
          <p className="mb-3 text-xs text-gray-500">{t(DEBT_OWNER[mode].label)} · <Link href="/supplier/dealers" className={`${actionLink} ml-1 min-h-8 px-2.5 py-1 text-xs`}>{t("изменить")}</Link></p>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-gray-500">{t("Взял товара (по ценам завода)")}</dt><dd className="font-semibold tabular-nums">{t.money(d.money.taken)}</dd></div>
            <div className="flex justify-between"><dt className="text-gray-500">{t("Сдал денег заводу")}</dt><dd className="font-semibold text-emerald-700 tabular-nums">{t.money(d.money.returned)}</dd></div>
            <div className="flex justify-between border-t border-gray-100 pt-2 text-base"><dt className="font-semibold">{t("Должен заводу")}</dt><dd className={d.money.owes > 0 ? "font-bold text-red-700 tabular-nums" : "font-bold tabular-nums"}>{t.money(d.money.owes)}</dd></div>
          </dl>
          <Link href="/supplier/cash" className={`${actionLink} mt-3`}>{t("Принять деньги в «Кассе» →")}</Link>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">{t("Наценка дилера")}</h2>
          <MarkupForm dealerId={d.id} markup={d.markup} />
          <form action={removeDealerAction} className="mt-4 border-t border-gray-100 pt-3">
            <input type="hidden" name="dealerId" value={d.id} />
            <SubmitButton variant="ghost" confirm="Снять отметку «дилер»? Человек останется доставщиком, заказы и деньги не изменятся.">{t("Больше не дилер")}</SubmitButton>
          </form>
        </Card>
        <Card className="p-0 sm:p-0" data-testid="dealer-shops">
          <h2 className="px-4 pt-4 pb-2 font-semibold sm:px-6">{t("Магазины дилера")}</h2>
          {d.shops.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-gray-500 sm:px-6">{t("Пока нет доставленных заказов")}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-gray-500">
                <tr><th className="px-4 py-1 text-left font-medium sm:px-6">{t("Магазин")}</th><th className="px-2 py-1 text-right font-medium">{t("Прошлый месяц")}</th><th className="px-4 py-1 text-right font-medium sm:px-6">{t("Этот месяц")}</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {d.shops.map((s) => {
                  const dropped = d.dropped.some((x) => x.id === s.id);
                  return (
                    <tr key={s.id} data-dropped={dropped || undefined}>
                      <td className="px-4 py-2 sm:px-6">
                        <Link href={`/supplier/shops/${s.id}`} className="hover:underline">{s.name}</Link>
                        {dropped && <span className="ml-2"><Badge color="amber">{t("берёт меньше")}</Badge></span>}
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap text-gray-500 tabular-nums">{t.money(s.before)}</td>
                      <td className="px-4 py-2 text-right font-medium whitespace-nowrap tabular-nums sm:px-6">{t.money(s.now)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
        <Card className="p-0 sm:p-0" data-testid="dealer-prices">
          <h2 className="px-4 pt-4 font-semibold sm:px-6">{t("Цены: завод и дилер")}</h2>
          <p className="px-4 pb-2 text-xs text-gray-500 sm:px-6">{t("Пилот: цену дилера видит завод, магазинам пока показывается цена завода.")}</p>
          <table className="w-full text-sm">
            <thead className="text-xs text-gray-500">
              <tr><th className="px-4 py-1 text-left font-medium sm:px-6">{t("Товар")}</th><th className="px-2 py-1 text-right font-medium">{t("Завод")}</th><th className="px-4 py-1 text-right font-medium sm:px-6">{t("Дилер")}</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {units.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-1.5 sm:px-6">{u.product.name} <span className="text-gray-500">· {t(unitName(u))}</span></td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap text-gray-500 tabular-nums">{t.money(u.price)}</td>
                  <td className="px-4 py-1.5 text-right font-medium whitespace-nowrap text-emerald-800 tabular-nums sm:px-6">{t.money(dealerPrice(Number(u.price), d.markup))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}
