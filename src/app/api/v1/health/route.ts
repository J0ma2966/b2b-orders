import { json } from "@/lib/api/http";

// Проверка связи для приложения: сервер доступен, его время и версия API
export async function GET() {
  return json({ ok: true, api: "v1", serverTime: new Date().toISOString() });
}
