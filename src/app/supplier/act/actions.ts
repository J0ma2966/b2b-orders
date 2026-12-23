"use server";

import { isRepeat, REPEATED } from "@/lib/once";
import { requireActiveSupplier } from "@/lib/auth/current";
import { writeAudit } from "@/lib/audit";
import { supplierServesShop } from "@/lib/delivery";
import { notifyShop } from "@/lib/orders";
import { formatMoney } from "@/lib/format";
import { success, type FormState } from "@/lib/forms";
import { db } from "@/lib/db";
import { actPeriod, buildAct } from "@/lib/act";

const ACT_GAP_MS = 10 * 60_000;
const roleTag = (role: string) => (role === "OWNER" ? "SUPPLIER_OWNER" : "SUPPLIER_ADMIN");

// «Отправить магазину»: итог акта сверки приходит владельцу магазина уведомлением (и в бот).
// Один и тот же акт — не чаще раза в 10 минут.
export async function sendActAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (isRepeat(formData)) return REPEATED;
  const ctx = await requireActiveSupplier();
  const shopId = String(formData.get("shopId") ?? "");
  if (!(await supplierServesShop(db, ctx.supplier.id, shopId))) return { error: "Магазин не найден" };
  const { fromStr, toStr } = actPeriod({ period: "custom", from: String(formData.get("from") ?? ""), to: String(formData.get("to") ?? "") });
  const act = await buildAct(ctx.supplier.id, shopId, fromStr, toStr);
  if (!act) return { error: "Магазин не найден" };
  const key = `${shopId}:${fromStr}:${toStr}`;
  const recent = await db.notification.findFirst({ where: { type: "act.sent", entity: "ActPeriod", entityId: key, createdAt: { gt: new Date(Date.now() - ACT_GAP_MS) } } });
  if (recent) return { error: "Этот акт уже отправлен магазину" };
  const d = (s: string) => s.split("-").reverse().join(".");
  await notifyShop(shopId, {
    type: "act.sent",
    title: `Акт сверки: ${ctx.supplier.displayName}`,
    body: [
      `Период ${d(fromStr)} – ${d(toStr)}`,
      `Было ${formatMoney(act.opening)}`,
      `Взяли товара ${formatMoney(act.took.sum)}`,
      `Оплатили ${formatMoney(act.paid.sum)}`,
      `Долг на ${d(toStr)}: ${formatMoney(act.closing)}`,
    ].join(" · "),
    link: `/shop/act/${ctx.supplier.id}?period=custom&from=${fromStr}&to=${toStr}`,
    entity: "ActPeriod",
    entityId: key,
  }, db, true);
  await writeAudit({ entity: "Shop", entityId: shopId, action: "act.send", actorRole: roleTag(ctx.membership.role), supplierId: ctx.supplier.id, shopId });
  return success("Акт отправлен магазину");
}
