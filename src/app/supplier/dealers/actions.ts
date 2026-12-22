"use server";
import { isRepeat, REPEATED } from "@/lib/once";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { writeAudit } from "@/lib/audit";
import { parseMarkup, type DebtOwner } from "@/lib/dealer-core";
import { dealerCandidates } from "@/lib/dealers";
import { success, type FormState } from "@/lib/forms";

const role = (r: string) => (r === "OWNER" ? "SUPPLIER_OWNER" : "SUPPLIER_ADMIN");

// «Чей долг магазина?» — одна настройка завода, менять можно в любой момент (меняется только расчёт «должен»)
export async function saveDebtOwnerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireActiveSupplier();
  const v = String(formData.get("dealerDebt") ?? "");
  if (v !== "FACTORY" && v !== "DEALER") return { error: "Выберите, чей долг магазина" };
  const owner = v as DebtOwner;
  if (ctx.supplier.dealerDebt === owner) return success("Изменений нет");
  await db.supplier.update({ where: { id: ctx.supplier.id }, data: { dealerDebt: owner } });
  await writeAudit({ entity: "Supplier", entityId: ctx.supplier.id, action: "dealerDebt.update", actorRole: role(ctx.membership.role), supplierId: ctx.supplier.id, changes: [{ field: "dealerDebt", old: ctx.supplier.dealerDebt, new: owner }] });
  revalidatePath("/supplier/dealers", "layout");
  return success("Сохранено");
}

export async function addDealerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (isRepeat(formData)) return REPEATED;
  const ctx = await requireActiveSupplier();
  const userId = String(formData.get("userId") ?? "");
  const markup = parseMarkup(String(formData.get("markup") ?? "0") || "0");
  if (markup === null) return { fieldErrors: { markup: ["Наценка — число от 0 до 500"] } };
  if (!(await dealerCandidates(ctx.supplier.id)).some((c) => c.userId === userId)) return { error: "Выберите доставщика из списка" };
  const d = await db.dealer.create({ data: { supplierId: ctx.supplier.id, userId, markupPercent: markup } });
  await writeAudit({ entity: "Dealer", entityId: d.id, action: "create", actorRole: role(ctx.membership.role), supplierId: ctx.supplier.id, changes: [{ field: "markupPercent", old: null, new: markup }] });
  revalidatePath("/supplier/dealers");
  return success("Дилер добавлен");
}

async function ownDealer(id: string) {
  const ctx = await requireActiveSupplier();
  const dealer = await db.dealer.findUnique({ where: { id } });
  return { ctx, dealer: dealer && dealer.supplierId === ctx.supplier.id ? dealer : null };
}

export async function updateDealerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, dealer } = await ownDealer(String(formData.get("dealerId") ?? ""));
  if (!dealer) return { error: "Дилер не найден" };
  const markup = parseMarkup(String(formData.get("markup") ?? ""));
  if (markup === null) return { fieldErrors: { markup: ["Наценка — число от 0 до 500"] } };
  if (markup === Number(dealer.markupPercent)) return success("Изменений нет");
  await db.dealer.update({ where: { id: dealer.id }, data: { markupPercent: markup } });
  await writeAudit({ entity: "Dealer", entityId: dealer.id, action: "update", actorRole: role(ctx.membership.role), supplierId: ctx.supplier.id, changes: [{ field: "markupPercent", old: Number(dealer.markupPercent), new: markup }] });
  revalidatePath("/supplier/dealers", "layout");
  return success("Наценка сохранена");
}

// Снять отметку «дилер»: человек остаётся доставщиком, заказы и деньги не меняются
export async function removeDealerAction(formData: FormData) {
  const { ctx, dealer } = await ownDealer(String(formData.get("dealerId") ?? ""));
  if (!dealer) return;
  await db.dealer.delete({ where: { id: dealer.id } });
  await writeAudit({ entity: "Dealer", entityId: dealer.id, action: "delete", actorRole: role(ctx.membership.role), supplierId: ctx.supplier.id });
  revalidatePath("/supplier/dealers");
  redirect("/supplier/dealers");
}
