import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
import { addSupplierMember, TeamFieldError } from "@/lib/supplier-team";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";
import { teamView } from "@/lib/api/supplier-office";

export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  return json({ team: await teamView(ctx) });
});

const schema = z.object({ fullName: z.string().trim().min(1, "Обязательное поле").max(200), phone: z.string(), role: z.enum(["ADMIN", "COURIER"]) });

// Добавить администратора или доставщика. Новому человеку создаётся временный пароль:
// он приходит в ответе один раз (tempPassword), его передают сотруднику. Ответ нигде не
// сохраняется, поэтому Idempotency-Key здесь не действует: повтор вернёт «уже в команде»,
// а потерянный пароль выдаётся заново через reset-password.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, schema);
  const phone = normalizePhone(body.phone);
  if (!phone) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { phone: ["Телефон в формате +998 90 123-45-67"] });
  try {
    const r = await addSupplierMember({ userId: ctx.user.id, role: ctx.membership.role, supplier: ctx.supplier }, { fullName: body.fullName, phone, role: body.role });
    return json({ memberId: r.member.id, tempPassword: r.tempPassword, team: await teamView(ctx) }, 201);
  } catch (e) {
    if (e instanceof TeamFieldError) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { [e.field]: [e.message] });
    throw e;
  }
});
