import { PageHeader } from "@/components/ui";
import { ShopPicker } from "@/components/supplier/shop-picker";
import { requireActiveSupplier } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";

// «Акт сверки»: выберите магазин — откроется акт, готовый к печати
export default async function ActPickPage({ searchParams }: PageProps<"/supplier/act">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  return (
    <>
      <PageHeader title="Акт сверки" subtitle={t("Выберите магазин — откроется акт для печати")} />
      <ShopPicker supplierId={ctx.supplier.id} base="/documents/supplier/reconciliation" q={q} t={t} />
    </>
  );
}
