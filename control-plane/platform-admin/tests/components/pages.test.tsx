import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import ShellLayout from "@/app/(shell)/layout";
import HomePage from "@/app/(shell)/page";
import NotFound from "@/app/(shell)/not-found";
import CatchAll from "@/app/(shell)/[...slug]/page";
import UsersPage from "@/app/(shell)/users/page";
import UserDetailPage from "@/app/(shell)/users/[id]/page";
import TenantsPage from "@/app/(shell)/tenants/page";
import TenantDetailPage from "@/app/(shell)/tenants/[id]/page";
import LoginPage from "@/app/login/page";
import RootLayout from "@/app/layout";
import { LoginView, messageFor } from "@/app/login/login-view";
import { getTenant, getUser, listMembers, listTenants, listUserTenants, listUsers } from "@/lib/service-client/api";
import { getCurrent, requireSession } from "@/lib/session/current";
import { CurrentUserProvider } from "@/components/shell/current-user";
import { ALL_PERMISSIONS, makeMe, member, tenant, user } from "../support/ui";

jest.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  usePathname: () => "/users",
  useRouter: () => ({ refresh: jest.fn() }),
}));
jest.mock("@/lib/session/current", () => ({
  requireSession: jest.fn(),
  getCurrent: jest.fn(),
  readResult: async (r: { ok: boolean; data?: unknown; status: number }) => (r.ok ? { data: r.data } : { error: `ERR${r.status}` }),
}));
jest.mock("@/lib/service-client/api", () => ({
  listUsers: jest.fn(),
  getUser: jest.fn(),
  listUserTenants: jest.fn(),
  listTenants: jest.fn(),
  getTenant: jest.fn(),
  listMembers: jest.fn(),
}));

const requireSessionMock = requireSession as jest.Mock;
const ok = <T,>(data: T) => ({ ok: true, status: 200, data });
const fail = (status: number) => ({ ok: false, status, problem: {} });
const as = (permissions: typeof ALL_PERMISSIONS) => requireSessionMock.mockResolvedValue({ status: "ok", sid: "sid", me: makeMe(permissions) });
const view = (node: ReactNode, permissions = ALL_PERMISSIONS) => render(<CurrentUserProvider user={makeMe(permissions)}>{node}</CurrentUserProvider>);
const U = "22222222-2222-4222-8222-222222222222";
const T = "33333333-3333-4333-8333-333333333333";
const sp = (o: Record<string, string> = {}) => Promise.resolve(o);

beforeEach(() => jest.resetAllMocks());

describe("RootLayout / not-found / catch-all", () => {
  it("lang=zh-CN；404 页；兜底路由 notFound", () => {
    expect(RootLayout({ children: <p>x</p> }).props.lang).toBe("zh-CN");
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: "页面不存在" })).toBeInTheDocument();
    expect(() => CatchAll()).toThrow("NOT_FOUND");
  });
});

describe("(shell) layout", () => {
  it("已登录：渲染外壳（侧栏、顶栏、内容）", async () => {
    as(ALL_PERMISSIONS);
    render(await ShellLayout({ children: <p>内容</p> }));
    expect(screen.getByRole("navigation", { name: "主导航" })).toBeInTheDocument();
    expect(screen.getByText("内容")).toBeInTheDocument();
  });
  it("服务暂不可用：提示重试而不是踢人", async () => {
    requireSessionMock.mockResolvedValue({ status: "unavailable" });
    render(await ShellLayout({ children: <p>内容</p> }));
    expect(screen.getByRole("alert")).toHaveTextContent("暂时不可用");
    expect(screen.queryByText("内容")).not.toBeInTheDocument();
  });
});

describe("首页按权限分流", () => {
  it("USER_READ → /users；仅 TENANT_READ → /tenants；都没有 → 无权访问", async () => {
    as(["USER_READ", "TENANT_READ"]);
    await expect(HomePage()).rejects.toThrow("REDIRECT:/users");
    as(["TENANT_READ"]);
    await expect(HomePage()).rejects.toThrow("REDIRECT:/tenants");
    as([]);
    render(await HomePage());
    expect(screen.getByRole("alert")).toHaveTextContent("403");
    requireSessionMock.mockResolvedValue({ status: "unavailable" });
    expect(await HomePage()).toBeNull();
  });
});

describe("登录页", () => {
  it("未登录显示登录按钮，指向 /auth/login?returnTo=", async () => {
    (getCurrent as jest.Mock).mockResolvedValue({ status: "none" });
    render(await LoginPage({ searchParams: Promise.resolve({ returnTo: "/tenants" }) }));
    expect(screen.getByRole("link", { name: "登录" })).toHaveAttribute("href", "/auth/login?returnTo=%2Ftenants");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("已登录直接回到 returnTo；非法 returnTo 回落 /", async () => {
    (getCurrent as jest.Mock).mockResolvedValue({ status: "ok" });
    await expect(LoginPage({ searchParams: Promise.resolve({ returnTo: "/users" }) })).rejects.toThrow("REDIRECT:/users");
    await expect(LoginPage({ searchParams: Promise.resolve({ returnTo: "//evil.test" }) })).rejects.toThrow("REDIRECT:/");
  });
  it("?error= 显示可读提示（数组取第一个；未知值按失败处理，不回显）", async () => {
    (getCurrent as jest.Mock).mockResolvedValue({ status: "expired" });
    render(await LoginPage({ searchParams: Promise.resolve({ error: ["cancelled", "x"] }) }));
    expect(screen.getByRole("alert")).toHaveTextContent("你已取消登录");
    expect(screen.getByRole("link", { name: "重新登录" })).toBeInTheDocument();
    expect(messageFor("<script>")).toBe("登录失败，请重试");
    expect(messageFor("idp_unavailable")).toMatch(/暂时不可用/);
    expect(messageFor("request_expired")).toMatch(/失效/);
    expect(messageFor(undefined)).toBeNull();
    render(<LoginView />);
  });
});

describe("/users 页", () => {
  it("列表 + 过滤条件传给后端 + 创建入口", async () => {
    as(ALL_PERMISSIONS);
    (listUsers as jest.Mock).mockResolvedValue(ok({ items: [user()], page: 1, size: 20, total: 45 }));
    view(await UsersPage({ searchParams: sp({ q: "al", status: "ACTIVE", page: "1" }) }));
    expect(listUsers).toHaveBeenCalledWith("sid", { q: "al", status: "ACTIVE", page: 1, size: 20 });
    expect(screen.getByRole("link", { name: "alice" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "创建用户" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "上一页" })).toHaveAttribute("href", "/users?q=al&status=ACTIVE");
    expect(screen.getByRole("link", { name: "下一页" })).toHaveAttribute("href", "/users?q=al&status=ACTIVE&page=2");
  });
  it("审计员：只读（无创建、无行操作）", async () => {
    as(["USER_READ", "TENANT_READ"]);
    (listUsers as jest.Mock).mockResolvedValue(ok({ items: [user()], page: 0, size: 20, total: 1 }));
    view(await UsersPage({ searchParams: sp() }), ["USER_READ", "TENANT_READ"]);
    expect(screen.queryByRole("button", { name: "创建用户" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /编辑|停用/ })).not.toBeInTheDocument();
  });
  it("无 USER_READ → 无权访问且不请求后端；读取失败 → 内联中文提示；服务不可用 → null", async () => {
    as(["TENANT_READ"]);
    render(await UsersPage({ searchParams: sp() }));
    expect(screen.getByRole("alert")).toHaveTextContent("无权访问");
    expect(listUsers).not.toHaveBeenCalled();
    as(ALL_PERMISSIONS);
    (listUsers as jest.Mock).mockResolvedValue(fail(500));
    view(await UsersPage({ searchParams: sp() }));
    expect(screen.getAllByRole("alert").at(-1)).toHaveTextContent("ERR500");
    requireSessionMock.mockResolvedValue({ status: "unavailable" });
    expect(await UsersPage({ searchParams: sp() })).toBeNull();
  });
});

describe("/users/[id] 页", () => {
  it("详情 + 所属租户", async () => {
    as(ALL_PERMISSIONS);
    (getUser as jest.Mock).mockResolvedValue(ok(user()));
    (listUserTenants as jest.Mock).mockResolvedValue(ok([tenant()]));
    view(await UserDetailPage({ params: Promise.resolve({ id: U }) }));
    expect(screen.getByRole("heading", { name: "Alice" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acme Corp" })).toBeInTheDocument();
  });
  it("无 TENANT_READ 不请求租户；非 UUID → notFound；无 USER_READ → 无权访问；用户读取失败/租户读取失败显示提示", async () => {
    as(["USER_READ"]);
    (getUser as jest.Mock).mockResolvedValue(ok(user()));
    view(await UserDetailPage({ params: Promise.resolve({ id: U }) }), ["USER_READ"]);
    expect(listUserTenants).not.toHaveBeenCalled();
    await expect(UserDetailPage({ params: Promise.resolve({ id: "../x" }) })).rejects.toThrow("NOT_FOUND");
    as(["TENANT_READ"]);
    render(await UserDetailPage({ params: Promise.resolve({ id: U }) }));
    expect(screen.getAllByRole("alert").at(-1)).toHaveTextContent("无权访问");
    as(ALL_PERMISSIONS);
    (getUser as jest.Mock).mockResolvedValue(fail(500));
    view(await UserDetailPage({ params: Promise.resolve({ id: U }) }));
    expect(screen.getAllByRole("alert").at(-1)).toHaveTextContent("ERR500");
    (getUser as jest.Mock).mockResolvedValue(ok(user()));
    (listUserTenants as jest.Mock).mockResolvedValue(fail(500));
    view(await UserDetailPage({ params: Promise.resolve({ id: U }) }));
    expect(screen.getAllByRole("alert").at(-1)).toHaveTextContent("ERR500");
    requireSessionMock.mockResolvedValue({ status: "unavailable" });
    expect(await UserDetailPage({ params: Promise.resolve({ id: U }) })).toBeNull();
  });
});

describe("/tenants 页", () => {
  it("目录 + 创建入口 + 过滤", async () => {
    as(ALL_PERMISSIONS);
    (listTenants as jest.Mock).mockResolvedValue(ok({ items: [tenant()], page: 0, size: 20, total: 1 }));
    view(await TenantsPage({ searchParams: sp({ q: "ac", status: "SUSPENDED", page: "x" }) }));
    expect(listTenants).toHaveBeenCalledWith("sid", { q: "ac", status: "SUSPENDED", page: 0, size: 20 });
    expect(screen.getByRole("button", { name: "创建租户" })).toBeInTheDocument();
  });
  it("审计员无创建入口；无 TENANT_READ → 无权访问；失败提示；服务不可用 → null", async () => {
    as(["USER_READ", "TENANT_READ"]);
    (listTenants as jest.Mock).mockResolvedValue(ok({ items: [], page: 0, size: 20, total: 0 }));
    view(await TenantsPage({ searchParams: sp() }), ["TENANT_READ"]);
    expect(screen.queryByRole("button", { name: "创建租户" })).not.toBeInTheDocument();
    as(["USER_READ"]);
    render(await TenantsPage({ searchParams: sp() }));
    expect(screen.getByRole("alert")).toHaveTextContent("无权访问");
    as(ALL_PERMISSIONS);
    (listTenants as jest.Mock).mockResolvedValue(fail(503));
    view(await TenantsPage({ searchParams: sp() }));
    expect(screen.getAllByRole("alert").at(-1)).toHaveTextContent("ERR503");
    requireSessionMock.mockResolvedValue({ status: "unavailable" });
    expect(await TenantsPage({ searchParams: sp() })).toBeNull();
  });
});

describe("/tenants/[id] 页", () => {
  const params = Promise.resolve({ id: T });
  it("详情 + 成员 + 成员分页参数 mpage", async () => {
    as(ALL_PERMISSIONS);
    (getTenant as jest.Mock).mockResolvedValue(ok(tenant()));
    (listMembers as jest.Mock).mockResolvedValue(ok({ items: [member()], page: 1, size: 20, total: 41 }));
    view(await TenantDetailPage({ params, searchParams: sp({ mpage: "1" }) }));
    expect(listMembers).toHaveBeenCalledWith("sid", T, { page: 1, size: 20 });
    expect(screen.getByRole("heading", { name: "Acme Corp" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加成员" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "下一页" })).toHaveAttribute("href", `/tenants/${T}?mpage=2`);
  });
  it("非 UUID → notFound；无权限；租户/成员读取失败；服务不可用", async () => {
    await expect(TenantDetailPage({ params: Promise.resolve({ id: "nope" }), searchParams: sp() })).rejects.toThrow("NOT_FOUND");
    as(["USER_READ"]);
    render(await TenantDetailPage({ params, searchParams: sp() }));
    expect(screen.getByRole("alert")).toHaveTextContent("无权访问");
    as(ALL_PERMISSIONS);
    (getTenant as jest.Mock).mockResolvedValue(fail(500));
    view(await TenantDetailPage({ params, searchParams: sp() }));
    expect(screen.getAllByRole("alert").at(-1)).toHaveTextContent("ERR500");
    (getTenant as jest.Mock).mockResolvedValue(ok(tenant()));
    (listMembers as jest.Mock).mockResolvedValue(fail(500));
    view(await TenantDetailPage({ params, searchParams: sp() }));
    expect(screen.getAllByRole("alert").at(-1)).toHaveTextContent("ERR500");
    requireSessionMock.mockResolvedValue({ status: "unavailable" });
    expect(await TenantDetailPage({ params, searchParams: sp() })).toBeNull();
  });
});
