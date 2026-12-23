import { Card, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { unitName } from "@/lib/catalog";
import { getT } from "@/lib/i18n/server";
import { BonusForm } from "../form";

// Новая акция — отдельный экран одной цели
export default async function NewBonusPage() {
  const [t, ctx] = await Promise.all([getT(), requireActiveSupplier()]);
  const units = await db.productUnit.findMany({
    where: { isActive: true, product: { supplierId: ctx.supplier.id, archivedAt: null } },
    include: { product: true },
    orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }],
  });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
  return (
    <>
      <PageHeader title="Новая акция" subtitle={t("Например: купил 10 штук — 1 в подарок")} />
      <Card>
        <BonusForm today={today} units={units.map((u) => ({ id: u.id, label: `${u.product.name} — ${t(unitName(u))}` }))} />
      </Card>
    </>
  );
}
