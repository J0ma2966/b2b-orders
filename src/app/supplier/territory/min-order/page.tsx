import { Alert, ButtonLink, Card, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { requireSupplier } from "@/lib/auth/current";
import { scheduleView } from "@/lib/delivery-schedule";
import { minOrderView } from "@/lib/min-order";
import { getT } from "@/lib/i18n/server";
import { TerritorySteps } from "../steps";
import { MinOrderBoard } from "./min-order-form";

// Минимальная сумма заказа по районам: поставщик создаёт лимиты («Город — 1 000 000 сум»)
// и отмечает в каждом свои районы. Магазин района без лимита заказывает на любую сумму.
export default async function TerritoryMinOrderPage() {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const t = await getT();
  const [view, schedule] = await Promise.all([minOrderView(ctx.supplier.id, t), scheduleView(ctx.supplier.id, t)]);
  const ids = view.territories.map((x) => x.territoryId);
  const own = new Set(ids);
  // Сколько магазинов в каждом районе поставщика (сам район или город, куда входит точка)
  const shops = await db.shop.findMany({
    where: { isBlocked: false, OR: [{ territoryId: { in: ids } }, { territory: { parentId: { in: ids } } }] },
    select: { territoryId: true, territory: { select: { parentId: true } } },
  });
  const shopCount: Record<string, number> = {};
  for (const s of shops) {
    const hit = own.has(s.territoryId) ? s.territoryId : s.territory.parentId && own.has(s.territory.parentId) ? s.territory.parentId : null;
    if (hit) shopCount[hit] = (shopCount[hit] ?? 0) + 1;
  }
  const done = [...(schedule.territories.length ? [1] : []), ...(schedule.assignments.length ? [2] : []), ...(schedule.territories.some((x) => x.weekdays.length) ? [3] : [])];
  return (
    <>
      <PageHeader title="Районы и дни доставки" />
      <TerritorySteps step={4} done={done} />
      {view.territories.length === 0 ? (
        <Alert tone="info">
          {t("Сначала отметьте районы, куда вы возите.")} <ButtonLink href="/supplier/territory" variant="secondary" className="ml-2">{t("Шаг 1. Районы")}</ButtonLink>
        </Alert>
      ) : (
        <Card className="max-w-4xl">
          <h2 className="mb-1 text-base font-semibold">{t("Минимальная сумма заказа")}</h2>
          <p className="mb-4 text-sm text-gray-500">
            {t("Создайте лимит, например «Город — 1 000 000 сум», и отметьте районы, где он действует. В дальние районы можно сделать отдельный лимит побольше. Магазин заранее видит минимум для своего района и не сможет оформить заказ на меньшую сумму. В районах без лимита минимума нет.")}
          </p>
          <MinOrderBoard
            limits={view.limits}
            territories={view.territories.map((x) => ({ id: x.territoryId, name: x.name, label: x.label, limitId: x.limitId, shops: shopCount[x.territoryId] ?? 0 }))}
          />
        </Card>
      )}
    </>
  );
}
