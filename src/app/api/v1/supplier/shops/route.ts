import { supplierAuth } from "@/lib/api/auth";
import { api, json, queryOf } from "@/lib/api/http";
import { shopsView } from "@/lib/api/supplier-office";

// Магазины поставщика и их задолженность. ?filter=overdue|due|debt|prepay|none|credit, ?q= название
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req);
  const q = queryOf(req);
  return json(await shopsView(ctx, { q: q.str("q"), filter: q.str("filter") }));
});
