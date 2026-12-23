"use server";

import { revalidatePath } from "next/cache";
import { requireActiveSupplier } from "@/lib/auth/current";
import { resetAllRoutes } from "@/lib/route";

// «Пересчитать кратчайшие пути»: ручной порядок всех доставщиков сбрасывается,
// у каждого снова кратчайший объезд
export async function resetAllRoutesAction() {
  const ctx = await requireActiveSupplier();
  await resetAllRoutes(ctx.supplier.id);
  revalidatePath("/supplier/map");
  revalidatePath("/courier");
}
