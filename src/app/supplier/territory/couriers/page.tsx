import { Alert, ButtonLink, Card, PageHeader } from "@/components/ui";
import { requireSupplier } from "@/lib/auth/current";
import { scheduleView } from "@/lib/delivery-schedule";
import { getT } from "@/lib/i18n/server";
import { TerritorySteps } from "../steps";
import { SplitForm } from "./split-form";

// Шаг 2: районы делятся между доставщиками (в районе может быть и несколько — по разным дням)
export default async function TerritoryCouriersPage() {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const t = await getT();
  const view = await scheduleView(ctx.supplier.id, t);
  const done = [...(view.territories.length ? [1] : []), ...(view.assignments.length ? [2] : []), ...(view.territories.some((x) => x.weekdays.length) ? [3] : [])];
  return (
    <>
      <PageHeader title="Районы и дни доставки" />
      <TerritorySteps step={2} done={done} />
      {view.territories.length === 0 ? (
        <Alert tone="info">
          {t("Сначала отметьте районы, куда вы возите.")} <ButtonLink href="/supplier/territory" variant="secondary" className="ml-2">{t("Шаг 1. Районы")}</ButtonLink>
        </Alert>
      ) : view.deliverers.length === 0 ? (
        <Card className="max-w-3xl space-y-3">
          <Alert tone="warning">{t("В команде нет никого, кто развозит заказы. Добавьте доставщика или включите себе «Сам развожу заказы».")}</Alert>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/supplier/team">{t("Сотрудники и доставщики")}</ButtonLink>
            <ButtonLink href="/supplier/territory/days" variant="secondary">{t("Отметить дни без доставщиков")}</ButtonLink>
          </div>
        </Card>
      ) : (
        <Card className="max-w-4xl">
          <h2 className="mb-1 text-base font-semibold">{t("Шаг 2. Кто в какой район ездит")}</h2>
          <SplitForm
            territories={view.territories.map((x) => ({ id: x.territoryId, name: x.name, label: x.label }))}
            deliverers={view.deliverers.map((d) => ({ id: d.id, name: d.name, owner: d.role === "OWNER" }))}
            selected={view.assignments.map((a) => [a.territoryId, a.courierId])}
          />
        </Card>
      )}
    </>
  );
}
