import "server-only";
import { db } from "@/lib/db";
import { accountState } from "./accounts";
import { notifyShop } from "./orders";
import { formatMoney } from "./format";

const num = (v: { toString(): string } | null | undefined) => (v == null ? 0 : Number(v.toString()));

// Этап 2: поставщик сам напоминает магазину о долге (кнопка в карточке магазина). Не чаще раза в сутки
// на магазин — повторное нажатие только скажет, когда уже напоминали.
export const DEBT_REMIND_GAP_MS = 24 * 3_600_000;

export async function remindDebt(supplier: { id: string; displayName: string }, shopId: string, now = new Date()) {
  const account = await db.shopAccount.findUnique({ where: { shopId_supplierId: { shopId, supplierId: supplier.id } } });
  if (!account || num(account.balance) <= 0) return { ok: false as const, reason: "У магазина нет долга" };
  const last = await db.notification.findFirst({
    where: { type: "debt.reminder", entity: "ShopAccount", entityId: account.id, createdAt: { gt: new Date(now.getTime() - DEBT_REMIND_GAP_MS) } },
    orderBy: { createdAt: "desc" },
  });
  if (last) return { ok: false as const, reason: "Сегодня уже напоминали", at: last.createdAt };
  const { aging } = await accountState(db, shopId, supplier.id, now);
  const sum = formatMoney(num(account.balance));
  await notifyShop(shopId, {
    type: "debt.reminder",
    title: `Напоминание о долге: ${supplier.displayName}`,
    body: aging && aging.overdueAmount > 0 ? `Долг ${sum}, из них просрочено ${formatMoney(aging.overdueAmount)}. Пожалуйста, погасите его.` : `Долг ${sum}. Пожалуйста, не забудьте оплатить.`,
    link: "/shop/debts",
    entity: "ShopAccount",
    entityId: account.id,
  });
  return { ok: true as const };
}
