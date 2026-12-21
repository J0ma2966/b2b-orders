import { CrumbName } from "@/components/shell/crumb-name";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { requireSupplier } from "@/lib/auth/current";
import { scheduleView } from "@/lib/delivery-schedule";
import { delivererWhere } from "@/lib/supplier-roles";
import { formatPhone } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";
import { CourierScheduleForm } from "./schedule-form";

// Районы и дни одного доставщика (вход из «Сотрудники и доставщики»). Общая неделя — «Районы и дни доставки».
export default async function MemberSchedulePage({ params }: PageProps<"/supplier/team/[memberId]">) {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const t = await getT();
  const { memberId } = await params;
  const member = await db.supplierMember.findFirst({ where: { id: memberId, supplierId: ctx.supplier.id }, include: { user: true } });
  if (!member) notFound();
  const deliverer = await db.supplierMember.count({ where: { id: member.id, ...delivererWhere } });
  const view = await scheduleView(ctx.supplier.id, t);
  const names = new Map(view.deliverers.map((d) => [d.id, d.name]));
  return (
    <>
      <CrumbName name={t.person(member.user.fullName)} />
      <PageHeader
        title={t.person(member.user.fullName)}
        subtitle={
          <>
            {formatPhone(member.user.phone)}
          </>
        }
      />
      {!deliverer ? (
        <Alert tone="info">{t("Этот сотрудник не развозит заказы. Включите ему «Развозит сам» или добавьте доставщика.")}</Alert>
      ) : view.territories.length === 0 ? (
        <Alert tone="info">
          {t("Сначала отметьте районы, куда вы возите.")} <Link href="/supplier/territory" className="font-semibold underline">{t("Районы и дни доставки")}</Link>
        </Alert>
      ) : (
        <Card className="max-w-4xl">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">{t("Районы и дни выезда")}</h2>
            <Link href="/supplier/territory/days" className="text-sm font-medium text-brand-700 hover:underline">{t("Вся неделя по всем доставщикам")}</Link>
          </div>
          <CourierScheduleForm
            courierId={member.userId}
            places={view.territories.map((x) => ({ id: x.territoryId, name: x.name, label: x.label }))}
            mine={view.assignments.filter((a) => a.courierId === member.userId).map((a) => ({ territoryId: a.territoryId, weekdays: a.weekdays }))}
            others={view.assignments.filter((a) => a.courierId !== member.userId).map((a) => ({ territoryId: a.territoryId, name: names.get(a.courierId) ?? "", weekdays: a.weekdays }))}
          />
        </Card>
      )}
    </>
  );
}
