import Link from "next/link";
import { notFound } from "next/navigation";
import { Printer } from "lucide-react";
import { CrumbName } from "@/components/shell/crumb-name";
import { ExportBar } from "@/components/ui/export-link";
import { ActView } from "@/components/act/act-view";
import { requireActiveSupplier } from "@/lib/auth/current";
import { actPeriod, buildAct } from "@/lib/act";
import { getT } from "@/lib/i18n/server";
import { SendActButton } from "../send-act";

// Акт сверки с магазином на телефоне; печать с подписями — отдельной кнопкой
export default async function ActPage({ params, searchParams }: PageProps<"/supplier/act/[shopId]">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { shopId } = await params;
  const { period, fromStr, toStr } = actPeriod(await searchParams);
  const act = await buildAct(ctx.supplier.id, shopId, fromStr, toStr);
  if (!act) notFound();
  const q = `period=custom&from=${fromStr}&to=${toStr}`;
  return (
    <>
      <CrumbName name={act.shop.name} />
      <ActView t={t} act={act} side="supplier" name={act.shop.name} phone={act.shop.phone} period={period} fromStr={fromStr} toStr={toStr} base={`/supplier/act/${shopId}`} orderHref={(id) => `/supplier/orders/${id}`}>
        <div className="space-y-3">
          <ExportBar href={`/api/export/supplier/act?shop=${shopId}&${q}`} hint="В файле — все операции за этот период" />
          <Link href={`/documents/supplier/reconciliation/${shopId}?from=${fromStr}&to=${toStr}`} className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-surface px-4 text-[15px] font-semibold text-gray-800 ring-1 ring-gray-300" data-testid="act-print">
            <Printer className="size-4" aria-hidden /> {t("Печать или PDF с подписями")}
          </Link>
          <SendActButton shopId={shopId} from={fromStr} to={toStr} />
        </div>
      </ActView>
    </>
  );
}
