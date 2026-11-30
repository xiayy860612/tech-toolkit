import "server-only";
import { z } from "zod";
import { getConfig } from "@/lib/config";
import type { components } from "./types.generated";

export type Me = components["schemas"]["Me"];

// 与 contracts/platform-service-api.yaml 的 Me 对应；运行时校验，编译期由 types.generated.ts 保证一致
const meSchema = z.object({
  sub: z.string(),
  username: z.string(),
  displayName: z.string().min(1),
  email: z.string().nullable().optional(),
  initial: z.string().min(1).max(4),
}) satisfies z.ZodType<Me>;

export type MeResult =
  | { status: "ok"; me: Me }
  | { status: "unauthenticated" }
  | { status: "service_unavailable" };

const TIMEOUT_MS = 5_000;

/** 以会话访问令牌调用 platform-service `GET /api/v1/me`（令牌只在服务端使用） */
export async function getMe(accessToken: string): Promise<MeResult> {
  try {
    const res = await fetch(`${getConfig().serviceUrl}/api/v1/me`, {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 401) return { status: "unauthenticated" };
    if (res.status !== 200) return { status: "service_unavailable" };
    const parsed = meSchema.safeParse(await res.json());
    return parsed.success ? { status: "ok", me: parsed.data } : { status: "service_unavailable" };
  } catch {
    return { status: "service_unavailable" };
  }
}
