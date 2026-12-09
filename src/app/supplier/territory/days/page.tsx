import { Alert, ButtonLink, Card, PageHeader } from "@/components/ui";
import { requireSupplier } from "@/lib/auth/current";
import { scheduleView } from "@/lib/delivery-schedule";
import { getT } from "@/lib/i18n/server";
import { TerritorySteps } from "../steps";
import { DaysForm } from "./days-form";

// Шаг 3: у каждого доставщика — дни выезда в его районы; время приёма заказов
export default async function TerritoryDaysPage() {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const t = await getT();
  const view = await scheduleView(ctx.supplier.id, t);
  const done = [...(view.territories.length ? [1] : []), ...(view.assignments.length ? [2] : []), ...(view.territories.some((x) => x.weekdays.length) ? [3] : [])];
  const assigned = new Set(view.assignments.map((a) => a.territoryId));
  return (
    <>
      <PageHeader title="Районы и дни доставки" />
      <TerritorySteps step={3} done={done} />
      {view.territories.length === 0 ? (
        <Alert tone="info">
          {t("Сначала отметьте районы, куда вы возите.")} <ButtonLink href="/supplier/territory" variant="secondary" className="ml-2">{t("Шаг 1. Районы")}</ButtonLink>
        </Alert>
      ) : (
        <DaysForm
          cutoffHour={view.cutoffHour}
          territories={view.territories.map((x) => ({ id: x.territoryId, name: x.name }))}
          deliverers={view.deliverers.map((d) => ({ id: d.id, name: d.name, owner: d.role === "OWNER" }))}
          assignments={view.assignments}
          // Районы без доставщика: дни хранятся у самого района
          unassigned={view.territories.filter((x) => !assigned.has(x.territoryId)).map((x) => ({ territoryId: x.territoryId, weekdays: x.weekdays }))}
        />
      )}
      {view.territories.length > 0 && view.deliverers.length > 0 && assigned.size === 0 && (
        <Card className="mt-4 max-w-4xl">
          <p className="text-sm text-gray-600">{t("Районы ещё не разделены между доставщиками.")}</p>
          <ButtonLink href="/supplier/territory/couriers" variant="secondary" className="mt-2">{t("Шаг 2. Доставщики")}</ButtonLink>
        </Card>
      )}
    </>
  );
}
