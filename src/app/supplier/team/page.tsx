import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { scheduleView } from "@/lib/delivery-schedule";
import { WEEKDAY_SHORT } from "@/lib/order-core";
import { actionLink, Badge, Card, cn, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { LoadMore } from "@/components/ui/load-more";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import { SubmitButton } from "@/components/ui/submit-button";
import { db } from "@/lib/db";
import { requireSupplier } from "@/lib/auth/current";
import { formatPhone } from "@/lib/phone";
import { SUPPLIER_ROLE_LABEL } from "@/lib/statuses";
import { assignableRoles, canManageMember, canSetDelivers } from "@/lib/supplier-roles";
import { toggleMemberAction } from "../actions";
import { AddMemberPanel, DeliversToggle, ResetPasswordButton } from "./forms";
import { getT } from "@/lib/i18n/server";

// С плитки «Доставщики» (?only=couriers) — только те, кто развозит.
// Сверху — «Добавить», потом поиск по имени или телефону, список — по 15 («Показать ещё»).
export default async function TeamPage({ searchParams }: PageProps<"/supplier/team">) {
  const t = await getT();
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const sp = await searchParams;
  const couriersOnly = sp.only === "couriers";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const shown = shownFrom(sp, SUPPLIER_STEP);
  const digits = q.replace(/\D/g, "");
  const where = {
    supplierId: ctx.supplier.id,
    ...(couriersOnly && { OR: [{ role: "COURIER" as const }, { delivers: true }] }),
    ...(q && {
      AND: [{ OR: [{ user: { fullName: { contains: q, mode: "insensitive" as const } } }, ...(digits.length >= 2 ? [{ user: { phone: { contains: digits } } }] : [])] }],
    }),
  };
  const [members, total] = await Promise.all([
    db.supplierMember.findMany({ where, include: { user: true }, orderBy: [{ role: "asc" }, { createdAt: "asc" }], take: shown }),
    db.supplierMember.count({ where }),
  ]);
  const roles = assignableRoles(ctx.membership.role);
  // Режим «через дилеров по районам»: в форме есть «Дилер» (доставщик с наценкой), в списке — отметка «Дилер»
  const dealerMode = ctx.supplier.salesMode === "DEALERS";
  const dealerIds = new Set((await db.dealer.findMany({ where: { supplierId: ctx.supplier.id }, select: { userId: true } })).map((d) => d.userId));
  const roleOptions: [string, string][] = [...roles.map((r): [string, string] => [r, SUPPLIER_ROLE_LABEL[r]]), ...(dealerMode && roles.includes("COURIER") ? [["DEALER", "Дилер"] as [string, string]] : [])];
  // Районы и дни каждого, кто развозит (ссылка на его страницу)
  const view = await scheduleView(ctx.supplier.id, t);
  const placeName = new Map(view.territories.map((x) => [x.territoryId, x.name]));
  const scheduleOf = (userId: string) => view.assignments.filter((a) => a.courierId === userId);
  return (
    <>
      <PageHeader title={couriersOnly ? (dealerMode ? "Доставщики и дилеры" : "Доставщики") : dealerMode ? "Сотрудники, доставщики и дилеры" : "Сотрудники и доставщики"} />
      <div className="max-w-3xl space-y-4">
        {roles.length > 0 && (
          <AddMemberPanel
            roles={roleOptions}
            title={dealerMode ? "+ Добавить дилера или сотрудника" : couriersOnly ? "+ Добавить доставщика" : "+ Добавить сотрудника или доставщика"}
            startOpen={(total <= 1 && !q) || (dealerMode && sp.add === "dealer")}
            defaultRole={dealerMode && sp.add === "dealer" ? "DEALER" : undefined}
          />
        )}
        <FilterBar q={q} placeholder="Имя или телефон" hidden={{ only: couriersOnly ? "couriers" : undefined }} />
        {q && total === 0 && <p className="text-center text-sm text-gray-600">{t("Никого не нашли")}</p>}
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-gray-100">
            {members.map((m) => {
              const self = m.userId === ctx.auth.user.id;
              const manageable = canManageMember(ctx.membership.role, m.role) && !self;
              const courier = m.isActive && (m.role === "COURIER" || m.delivers);
              const plan = scheduleOf(m.userId);
              return (
                <li key={m.id} className="flex flex-col gap-3 px-4 py-3.5" data-testid="member">
                  <div className={cn("flex flex-wrap items-start justify-between gap-2", !m.isActive && "opacity-60")}>
                    <div className="min-w-0">
                      <div className="font-medium">{t.person(m.user.fullName)}</div>
                      <div className="text-sm text-gray-500">
                        {formatPhone(m.user.phone)} · {t("с {date}", { date: t.date(m.createdAt) })}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dealerIds.has(m.userId) ? <Badge color="violet">{t("Дилер")}</Badge> : <Badge color={m.role === "COURIER" ? "blue" : "gray"}>{SUPPLIER_ROLE_LABEL[m.role]}</Badge>}
                      {!m.isActive && <Badge color="red">{t("Отключён")}</Badge>}
                    </div>
                  </div>
                  {courier && (
                    <Link href={`/supplier/team/${m.id}`} className={cn(actionLink, "w-full justify-start gap-2 text-left")} data-testid="member-schedule">
                      <CalendarDays className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0">
                        <b>{t("Районы и дни")}</b>
                        {": "}
                        {plan.length === 0
                          ? t("не назначены")
                          : plan.map((a) => `${placeName.get(a.territoryId)} (${a.weekdays.length ? a.weekdays.map((d) => t(WEEKDAY_SHORT[d - 1])).join(", ") : t("дни не отмечены")})`).join("; ")}
                      </span>
                    </Link>
                  )}
                  {m.isActive && canSetDelivers(ctx.membership.role, m.role, self) && <DeliversToggle memberId={m.id} delivers={m.delivers} className="block" />}
                  {manageable && (
                    <div className="grid grid-cols-2 gap-3">
                      <ResetPasswordButton memberId={m.id} />
                      <form action={toggleMemberAction}>
                        <input type="hidden" name="memberId" value={m.id} />
                        <SubmitButton
                          variant={m.isActive ? "dangerSoft" : "secondary"}
                          className="min-h-11 w-full px-2 text-sm"
                          confirm={m.isActive ? `Отключить ${m.user.fullName}?` : undefined}
                          data-testid="member-toggle"
                        >
                          {m.isActive ? "Отключить" : "Включить"}
                        </SubmitButton>
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <LoadMore shown={members.length} total={total} basePath="/supplier/team" params={{ only: couriersOnly ? "couriers" : undefined, q: q || undefined }} step={SUPPLIER_STEP} />
      </div>
    </>
  );
}
