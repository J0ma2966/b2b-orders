import { z } from "zod";
import { db } from "@/lib/db";
import { validDeviceToken } from "@/lib/native-push-core";
import { apiAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";

const schema = z.object({ platform: z.enum(["android", "ios"]), token: z.string() });

// Токен устройства для push (FCM на Android, APNs на iOS). Привязан к сессии: при выходе удаляется.
export const POST = api(async (req) => {
  const auth = await apiAuth(req, { allowTempPassword: true });
  const body = await readBody(req, schema);
  const platform = body.platform === "ios" ? ("IOS" as const) : ("ANDROID" as const);
  if (!validDeviceToken(platform, body.token)) throw new ApiError(400, "invalid_device_token", "Неверный токен устройства");
  const data = { userId: auth.user.id, sessionId: auth.session.id, platform };
  await db.deviceToken.upsert({ where: { token: body.token }, update: data, create: { ...data, token: body.token } });
  return json({ ok: true });
});

export const DELETE = api(async (req) => {
  const auth = await apiAuth(req, { allowTempPassword: true });
  const body = await readBody(req, z.object({ token: z.string() }));
  await db.deviceToken.deleteMany({ where: { token: body.token, userId: auth.user.id } });
  return json({ ok: true });
});
