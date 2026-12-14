/** @jest-environment node */
import { getCurrent, readResult, requireSession } from "@/lib/session/current";
import { getMe } from "@/lib/service-client/api";

const cookieGet = jest.fn();
const headerGet = jest.fn();
jest.mock("next/headers", () => ({
  cookies: async () => ({ get: cookieGet }),
  headers: async () => ({ get: headerGet }),
}));
jest.mock("@/lib/service-client/api", () => ({ getMe: jest.fn() }));

const me = { id: "u", username: "a", displayName: "A", platformRoles: [], permissions: [] };
const getMeMock = getMe as jest.Mock;

describe("session guard", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(console, "info").mockImplementation(() => {});
    headerGet.mockReturnValue("/users?q=a");
  });

  it("无 cookie → none；requireSession 重定向到 /login?returnTo=<原路径>", async () => {
    cookieGet.mockReturnValue(undefined);
    expect(await getCurrent()).toEqual({ status: "none" });
    await expect(requireSession()).rejects.toMatchObject({ digest: expect.stringContaining("/login?returnTo=%2Fusers%3Fq%3Da") });
  });

  it("/me 成功 → ok；401 → expired（重定向）；503 → unavailable（放行）", async () => {
    cookieGet.mockReturnValue({ value: "sid1" });
    getMeMock.mockResolvedValueOnce({ ok: true, status: 200, data: me });
    expect(await requireSession()).toMatchObject({ status: "ok", sid: "sid1" });
    getMeMock.mockResolvedValueOnce({ ok: false, status: 401, problem: {} });
    await expect(requireSession()).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
    getMeMock.mockResolvedValueOnce({ ok: false, status: 503, problem: {} });
    expect(await requireSession()).toEqual({ status: "unavailable" });
  });
});

describe("readResult", () => {
  beforeEach(() => headerGet.mockReturnValue("/"));
  it("成功返回 data；401 重定向；404 → notFound；其他返回中文 error", async () => {
    expect(await readResult({ ok: true, status: 200, data: 5 })).toEqual({ data: 5 });
    await expect(readResult({ ok: false, status: 401, problem: {} })).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
    await expect(readResult({ ok: false, status: 404, problem: {} })).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    expect(await readResult({ ok: false, status: 403, problem: {} })).toEqual({ error: expect.stringMatching(/权限/) });
  });
});
