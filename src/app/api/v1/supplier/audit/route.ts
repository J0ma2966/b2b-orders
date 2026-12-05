import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { auditView } from "@/lib/api/supplier-more";

// Журнал действий сотрудников компании, новые сверху. ?entity= — раздел (sections в ответе),
// ?q= — ID объекта или действие, ?page= и ?limit= — страницы.
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  const q = queryOf(req);
  return json(await auditView(ctx, { entity: q.str("entity"), q: q.str("q"), page: q.int("page", 1, 100_000), limit: q.int("limit", 50, 100) }, tOf(req)));
});
