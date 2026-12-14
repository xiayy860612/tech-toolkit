import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LogoutDialog } from "@/components/shell/logout-dialog";
import { Sidebar } from "@/components/shell/sidebar";
import { SessionExpiredDialog } from "@/components/shell/session-expired-dialog";
import { Topbar } from "@/components/shell/topbar";
import { CurrentUserProvider, useCurrentUser } from "@/components/shell/current-user";
import { UserMenu } from "@/components/shell/user-menu";
import { apiFetch } from "@/lib/api-client";
import { makeMe, renderAs } from "../support/ui";

let pathname = "/users";
jest.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ refresh: jest.fn() }) }));

describe("CurrentUserProvider", () => {
  it("在 Provider 外使用会报错", () => {
    const Bad = () => <p>{useCurrentUser().username}</p>;
    jest.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Bad />)).toThrow(/CurrentUserProvider/);
    (console.error as jest.Mock).mockRestore();
  });
  it("提供用户资料", () => {
    const Show = () => <p>{useCurrentUser().displayName}</p>;
    render(
      <CurrentUserProvider user={makeMe()}>
        <Show />
      </CurrentUserProvider>,
    );
    expect(screen.getByText("Admin User")).toBeInTheDocument();
  });
});

describe("Sidebar", () => {
  it("按权限显示入口；当前页 aria-current", () => {
    pathname = "/users/abc";
    renderAs(<Sidebar />, ["USER_READ", "TENANT_READ"]);
    expect(screen.getByRole("link", { name: "用户" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "租户" })).not.toHaveAttribute("aria-current");
  });
  it("只有 TENANT_READ 时不显示用户入口；无权限时没有任何入口", () => {
    const { unmount } = renderAs(<Sidebar />, ["TENANT_READ"]);
    expect(screen.queryByRole("link", { name: "用户" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "租户" })).toBeInTheDocument();
    unmount();
    renderAs(<Sidebar />, []);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

describe("Topbar / UserMenu", () => {
  it("显示平台角色与用户名；无角色时提示", () => {
    const { unmount } = renderAs(<Topbar />);
    expect(screen.getByText("平台管理员")).toBeInTheDocument();
    expect(screen.getByText("Admin User")).toBeInTheDocument();
    expect(screen.getByTestId("avatar")).toHaveTextContent("A");
    unmount();
    render(
      <CurrentUserProvider user={{ ...makeMe(), platformRoles: [], displayName: "" }}>
        <Topbar />
      </CurrentUserProvider>,
    );
    expect(screen.getByText("无平台角色")).toBeInTheDocument();
    expect(screen.getByText("admin", { selector: "span.text-sm" })).toBeInTheDocument();
  });

  it("头像菜单 → 退出登录 → 打开确认框", async () => {
    renderAs(<UserMenu />);
    await userEvent.click(screen.getByRole("button", { name: /Admin User/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "退出登录" }));
    expect(await screen.findByRole("dialog", { name: "退出登录?" })).toBeInTheDocument();
  });
});

describe("LogoutDialog", () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("确认后 POST /auth/logout（带自定义头），成功则整页跳转", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ redirectUrl: "http://issuer.test/connect/logout?x=1" }) });
    const navigate = jest.fn();
    render(<LogoutDialog open onOpenChange={() => {}} navigate={navigate} />);
    await userEvent.click(screen.getByRole("button", { name: "确认退出" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("http://issuer.test/connect/logout?x=1"));
    expect(fetchMock).toHaveBeenCalledWith("/auth/logout", { method: "POST", headers: { "X-Requested-With": "platform-admin" } });
  });

  it("失败：留在框内提示并可重试；取消关闭", async () => {
    fetchMock.mockResolvedValue({ ok: false });
    const onOpenChange = jest.fn();
    const navigate = jest.fn();
    render(<LogoutDialog open onOpenChange={onOpenChange} navigate={navigate} />);
    await userEvent.click(screen.getByRole("button", { name: "确认退出" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("退出失败");
    expect(navigate).not.toHaveBeenCalled();
    fetchMock.mockRejectedValue(new Error("net"));
    await userEvent.click(screen.getByRole("button", { name: "确认退出" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("默认的 navigate 使用 window.location.assign（此处仅验证渲染不报错）", () => {
    render(<LogoutDialog open={false} onOpenChange={() => {}} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("SessionExpiredDialog", () => {
  it("收到 401 通知后弹出，只有「重新登录」入口，指向 /login?returnTo=<当前路径>", async () => {
    render(<SessionExpiredDialog />);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    global.fetch = jest.fn().mockResolvedValue({ status: 401 }) as unknown as typeof fetch;
    await apiFetch("/api/users");
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("登录已过期");
    expect(screen.getByRole("link", { name: "重新登录" })).toHaveAttribute("href", expect.stringMatching(/^\/login\?returnTo=/));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument(); // 不可忽略
  });
});
