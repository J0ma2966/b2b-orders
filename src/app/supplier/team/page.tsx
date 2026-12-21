import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { scheduleView } from "@/lib/delivery-schedule";
import { WEEKDAY_SHORT } from "@/lib/order-core";
import { Badge, Card, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { db } from "@/lib/db";
import { requireSupplier } from "@/lib/auth/current";
import { formatPhone } from "@/lib/phone";
import { SUPPLIER_ROLE_LABEL } from "@/lib/statuses";
import { assignableRoles, canManageMember, canSetDelivers } from "@/lib/supplier-roles";
import { toggleMemberAction } from "../actions";
import { AddMemberForm, DeliversToggle, ResetPasswordButton } from "./forms";
import { getT } from "@/lib/i18n/server";

// С плитки «Доставщики» (?only=couriers) — только те, кто развозит
export default async function TeamPage({ searchParams }: PageProps<"/supplier/team">) {
  const t = await getT();
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const couriersOnly = (await searchParams).only === "couriers";
  const members = await db.supplierMember.findMany({
    where: { supplierId: ctx.supplier.id, ...(couriersOnly && { OR: [{ role: "COURIER" as const }, { delivers: true }] }) },
    include: { user: true },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });
  const roles = assignableRoles(ctx.membership.role);
  // Районы и дни каждого, кто развозит (ссылка на его страницу)
  const view = await scheduleView(ctx.supplier.id, t);
  const placeName = new Map(view.territories.map((x) => [x.territoryId, x.name]));
  const scheduleOf = (userId: string) => view.assignments.filter((a) => a.courierId === userId);
  return (
    <>
      <PageHeader title={couriersOnly ? "Доставщики" : "Сотрудники и доставщики"} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-0 sm:p-0 xl:col-span-2">
          <ul className="divide-y divide-gray-100">
            {members.map((m) => {
              const self = m.userId === ctx.auth.user.id;
              const manageable = canManageMember(ctx.membership.role, m.role) && !self;
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className={m.isActive ? "" : "opacity-50"}>
                    <div className="font-medium">{t.person(m.user.fullName)}</div>
                    <div className="text-xs text-gray-500">
                      {formatPhone(m.user.phone)} · {t("с {date}", { date: t.date(m.createdAt) })}
                    </div>
                    {m.isActive && (m.role === "COURIER" || m.delivers) && (
                      <Link href={`/supplier/team/${m.id}`} className="mt-1.5 flex max-w-md items-start gap-1.5 rounded-xl bg-brand-50 px-2.5 py-1.5 text-xs text-brand-700 hover:bg-brand-100">
                        <CalendarDays className="mt-px size-3.5 shrink-0" aria-hidden />
                        <span>
                          <b>{t("Районы и дни")}</b>
                          {": "}
                          {scheduleOf(m.userId).length === 0
                            ? t("не назначены")
                            : scheduleOf(m.userId)
                                .map((a) => `${placeName.get(a.territoryId)} (${a.weekdays.length ? a.weekdays.map((d) => t(WEEKDAY_SHORT[d - 1])).join(", ") : t("дни не отмечены")})`)
                                .join("; ")}
                        </span>
                      </Link>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color={m.role === "COURIER" ? "blue" : "gray"}>{SUPPLIER_ROLE_LABEL[m.role]}</Badge>
                    {m.delivers && m.role !== "COURIER" && <Badge color="blue">{t("Развозит сам")}</Badge>}
                    {!m.isActive && <Badge color="red">{t("Отключён")}</Badge>}
                    {m.isActive && canSetDelivers(ctx.membership.role, m.role, self) && <DeliversToggle memberId={m.id} delivers={m.delivers} />}
                    {manageable && (
                      <>
                        <ResetPasswordButton memberId={m.id} />
                        <form action={toggleMemberAction}>
                          <input type="hidden" name="memberId" value={m.id} />
                          <SubmitButton variant="ghost" className="min-h-0 px-2 py-1 text-xs" confirm={m.isActive ? `Отключить ${m.user.fullName}?` : undefined}>
                            {m.isActive ? "Отключить" : "Включить"}
                          </SubmitButton>
                        </form>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
        {roles.length > 0 && (
          <Card>
            <h2 className="mb-3 font-semibold">{t("Добавить")}</h2>
            <AddMemberForm roles={roles.map((r) => [r, SUPPLIER_ROLE_LABEL[r]])} />
          </Card>
        )}
      </div>
    </>
  );
}
