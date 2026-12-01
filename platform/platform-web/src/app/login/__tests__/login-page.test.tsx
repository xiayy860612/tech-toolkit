import { render, screen } from "@testing-library/react";
import { cookies } from "next/headers";
import LoginPage from "../page";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { resolveSession } from "@/lib/session/resolve";

jest.mock("next/headers", () => ({ cookies: jest.fn() }));
jest.mock("@/lib/session/resolve", () => ({ resolveSession: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

const setSid = (sid?: string) =>
  (cookies as jest.Mock).mockResolvedValue({ get: (n: string) => (n === SESSION_COOKIE && sid ? { value: sid } : undefined) });

beforeEach(() => {
  setSid();
  (resolveSession as jest.Mock).mockReset().mockResolvedValue({ status: "none" });
});

type Params = { error?: string; returnTo?: string };
const renderPage = async (params: Params = {}) => render(await LoginPage({ searchParams: Promise.resolve(params) }));

describe("专门登录页", () => {
  it("显示品牌区、选择登录方式与 Keycloak 登录按钮（href 带校验后的 returnTo），不自动跳转", async () => {
    await renderPage({ returnTo: "/users?page=2" });
    expect(screen.getByText("统一管理身份、应用与访问权限")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "登录管理后台" })).toBeInTheDocument();
    expect(screen.getByText("选择登录方式")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "使用 Keycloak 登录" })).toHaveAttribute(
      "href",
      `/auth/login?returnTo=${encodeURIComponent("/users?page=2")}`,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("缺省 returnTo 为 /", async () => {
    await renderPage();
    expect(screen.getByRole("link", { name: "使用 Keycloak 登录" })).toHaveAttribute("href", "/auth/login?returnTo=%2F");
  });

  it.each(["//evil.example", "https://x.example", "/\\evil"])("非法 returnTo %s 回落 /", async (rt) => {
    await renderPage({ returnTo: rt });
    expect(screen.getByRole("link", { name: "使用 Keycloak 登录" })).toHaveAttribute("href", "/auth/login?returnTo=%2F");
  });

  it.each([
    ["request_expired", "登录请求已失效，请重新登录"],
    ["cancelled", "你已取消登录"],
    ["idp_unavailable", "登录服务暂时不可用，请稍后重试"],
    ["failed", "登录失败，请重试"],
  ])("?error=%s 显示中文提示与重新登录按钮", async (code, message) => {
    await renderPage({ error: code, returnTo: "/a" });
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("link", { name: "重新登录" })).toHaveAttribute("href", "/auth/login?returnTo=%2Fa");
  });

  it("未知 error 值按 failed 处理，不回显原始值", async () => {
    await renderPage({ error: "<script>x</script>" });
    expect(screen.getByRole("alert")).toHaveTextContent("登录失败，请重试");
    expect(screen.queryByText(/script/)).not.toBeInTheDocument();
  });

  it("已登录访问 /login 服务端重定向到 returnTo（缺省 /）", async () => {
    setSid("sid-live");
    (resolveSession as jest.Mock).mockResolvedValue({ status: "ok", me: { sub: "u" } });
    await expect(LoginPage({ searchParams: Promise.resolve({ returnTo: "/users" }) })).rejects.toThrow("NEXT_REDIRECT /users");
    await expect(LoginPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT /");
    await expect(LoginPage({ searchParams: Promise.resolve({ returnTo: "//evil" }) })).rejects.toThrow("NEXT_REDIRECT /");
    expect(resolveSession).toHaveBeenCalledWith("sid-live", expect.anything());
  });

  it.each([{ status: "expired" }, { status: "none" }, { status: "unavailable" }])(
    "会话无效或 service 不可用（%j）时仍显示登录页",
    async (r) => {
      setSid("forged");
      (resolveSession as jest.Mock).mockResolvedValue(r);
      await renderPage();
      expect(screen.getByRole("heading", { name: "登录管理后台" })).toBeInTheDocument();
    },
  );
});
