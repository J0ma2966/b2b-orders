import { EmptyState, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { LoadMore } from "@/components/ui/load-more";
import { TabButtons } from "@/components/ui/tab-buttons";
import { ReplacementList } from "@/components/orders/replacement-view";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import type { ReplacementStatus } from "@/generated/prisma/enums";
import { getT } from "@/lib/i18n/server";

// Замены: три кнопки — ждут вашего решения, в работе (везут), закрытые. Список по 15.
const TABS = {
  wait: { label: "Новые", statuses: ["NEW"] },
  work: { label: "Везут", statuses: ["APPROVED", "ASSIGNED"] },
  closed: { label: "Закрытые", statuses: ["DONE", "CREDITED", "REJECTED", "CANCELLED"] },
} as const satisfies Record<string, { label: string; statuses: ReplacementStatus[] }>;
type Tab = keyof typeof TABS;

export default async function SupplierReplacementsPage({ searchParams }: PageProps<"/supplier/replacements">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  // Старые ссылки ?status=NEW (плитка «Замены») ведут на «Ждут решения»
  const tab: Tab = typeof sp.tab === "string" && sp.tab in TABS ? (sp.tab as Tab) : sp.status && sp.status !== "NEW" ? "closed" : "wait";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const shown = shownFrom(sp, SUPPLIER_STEP);
  const search = q ? { OR: [{ productName: { contains: q, mode: "insensitive" as const } }, { shop: { name: { contains: q, mode: "insensitive" as const } } }] } : {};
  const where = { supplierId: ctx.supplier.id, status: { in: [...TABS[tab].statuses] }, ...search };
  const [rows, total, counts] = await Promise.all([
    db.replacement.findMany({ where, include: { order: true, shop: true }, orderBy: { createdAt: tab === "closed" ? "desc" : "asc" }, take: shown }),
    db.replacement.count({ where }),
    db.replacement.groupBy({ by: ["status"], where: { supplierId: ctx.supplier.id }, _count: true }),
  ]);
  const count = (k: Tab) => counts.filter((c) => (TABS[k].statuses as readonly string[]).includes(c.status)).reduce((s, c) => s + c._count, 0);
  return (
    <>
      <PageHeader title="Замены" subtitle={t("Магазин просит заменить испорченный или не тот товар")} />
      <TabButtons
        testId="replacement-tabs"
        active={tab}
        tabs={(Object.keys(TABS) as Tab[]).map((k) => ({ key: k, label: TABS[k].label, href: `/supplier/replacements?tab=${k}`, count: count(k), urgent: k === "wait" }))}
      />
      <FilterBar q={q} placeholder="Товар или магазин" hidden={{ tab }} />
      {rows.length === 0 ? (
        <EmptyState>{q ? t("Ничего не найдено") : tab === "wait" ? t("Новых заявок нет — всё решено") : tab === "work" ? t("Сейчас замены никто не везёт") : t("Закрытых заявок пока нет")}</EmptyState>
      ) : (
        <ReplacementList rows={rows} href={(id) => `/supplier/replacements/${id}`} />
      )}
      <LoadMore shown={rows.length} total={total} basePath="/supplier/replacements" params={{ tab, q: q || undefined }} step={SUPPLIER_STEP} />
    </>
  );
}
