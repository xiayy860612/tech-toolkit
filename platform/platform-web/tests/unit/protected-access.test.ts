/** @jest-environment node */
import { NextRequest } from "next/server";
import { cookies, headers } from "next/headers";
import { GET as apiMe } from "@/app/api/me/route";
import ShellLayout from "@/app/(shell)/layout";
import { middleware } from "@/middleware";
import { requireSession } from "@/lib/session/current";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";

jest.mock("next/headers", () => ({ cookies: jest.fn(), headers: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function mockRequestContext(opts: { sid?: string; pathname?: string }) {
  (cookies as jest.Mock).mockResolvedValue({ get: (n: string) => (n === SESSION_COOKIE && opts.sid ? { value: opts.sid } : undefined) });
  (headers as jest.Mock).mockResolvedValue(new Headers(opts.pathname ? { "x-pathname": opts.pathname } : {}));
}

const newSession = () =>
  getSessionStore().create({
    sub: "u1",
    createdAt: new Date().toISOString(),
    lastAccessedAt: new Date().toISOString(),
    accessToken: "at",
    accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  });

describe("受保护页面守卫", () => {
  it("无会话 cookie → 302 /login?returnTo=<原路径>", async () => {
    mockRequestContext({ pathname: "/users?page=2" });
    await expect(requireSession()).rejects.toThrow("NEXT_REDIRECT /login?returnTo=%2Fusers%3Fpage%3D2");
  });

  it("未登录访问 / → /login?returnTo=%2F（不再直接跳 /auth/login）", async () => {
    mockRequestContext({ pathname: "/" });
    const err = await requireSession().catch((e) => e as Error);
    expect((err as Error).message).toBe("NEXT_REDIRECT /login?returnTo=%2F");
    expect((err as Error).message).not.toContain("/auth/login");
  });

  it.each(["//evil.example", "https://x.example/a", "/\\evil"])("非法路径 %s 的 returnTo 回落 /", async (p) => {
    mockRequestContext({ pathname: p });
    await expect(requireSession()).rejects.toThrow("NEXT_REDIRECT /login?returnTo=%2F");
  });

  it("无路径头时 returnTo 为 /", async () => {
    mockRequestContext({});
    await expect(requireSession()).rejects.toThrow("NEXT_REDIRECT /login?returnTo=%2F");
  });

  it("会话 id 未知（已销毁/伪造）→ 同样重定向", async () => {
    mockRequestContext({ sid: "forged", pathname: "/" });
    await expect(requireSession()).rejects.toThrow("NEXT_REDIRECT /login");
  });

  it("有效会话 → 返回会话", async () => {
    const s = await newSession();
    mockRequestContext({ sid: s.id, pathname: "/" });
    await expect(requireSession()).resolves.toMatchObject({ id: s.id });
  });

  it("(shell) layout 未登录时重定向，已登录时渲染子节点", async () => {
    mockRequestContext({ pathname: "/audit" });
    await expect(ShellLayout({ children: "x" })).rejects.toThrow("NEXT_REDIRECT /login?returnTo=%2Faudit");
    const s = await newSession();
    mockRequestContext({ sid: s.id, pathname: "/" });
    expect(await ShellLayout({ children: "x" })).toBeTruthy();
  });
});

describe("middleware", () => {
  it("把原始路径（含查询）写入 x-pathname 请求头", () => {
    const res = middleware(new NextRequest("http://localhost:3000/users?page=2"));
    expect(res.headers.get("x-middleware-request-x-pathname")).toBe("/users?page=2");
  });

  it("覆盖客户端伪造的 x-pathname", () => {
    const res = middleware(new NextRequest("http://localhost:3000/a", { headers: { "x-pathname": "//evil" } }));
    expect(res.headers.get("x-middleware-request-x-pathname")).toBe("/a");
  });
});

describe("GET /api/me 未登录", () => {
  it.each([undefined, "forged"])("sid=%s → 401 problem+json unauthenticated", async (sid) => {
    const req = new NextRequest("http://localhost:3000/api/me", { headers: sid ? { cookie: `${SESSION_COOKIE}=${sid}` } : {} });
    const res = await apiMe(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(await res.json()).toMatchObject({ status: 401, code: "unauthenticated" });
  });
});
