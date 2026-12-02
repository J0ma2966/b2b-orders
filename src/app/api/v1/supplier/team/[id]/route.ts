import { z } from "zod";
import { setSupplierMemberActive, setSupplierMemberDelivers } from "@/lib/supplier-team";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";
import { teamView } from "@/lib/api/supplier-office";

const schema = z.object({
  // false — отключить: сотрудник сразу теряет доступ, его доставки освобождаются
  isActive: z.boolean().optional(),
  // «Сам развожу заказы» для владельца и администратора
  delivers: z.boolean().optional(),
});

// Включить, отключить сотрудника или отметить, что он развозит сам. Запрос задаёт итог.
export const PUT = api<RouteContext<"/api/v1/supplier/team/[id]">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const actor = { userId: ctx.user.id, role: ctx.membership.role, supplier: ctx.supplier };
  let found = true;
  if (body.delivers !== undefined) found = !!(await setSupplierMemberDelivers(actor, id, body.delivers));
  if (found && body.isActive !== undefined) found = !!(await setSupplierMemberActive(actor, id, body.isActive));
  if (!found) throw new ApiError(404, "not_found", "Сотрудник не найден");
  return json({ team: await teamView(ctx) });
});
