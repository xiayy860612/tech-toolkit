import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CreateUserDialog } from "@/components/users/user-dialogs";
import { UserActions } from "@/components/users/user-actions";
import { UserDetail } from "@/components/users/user-detail";
import { UsersTable } from "@/components/users/users-table";
import { mutate } from "@/lib/mutate";
import { renderAs, tenant, user } from "../support/ui";

jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock("@/lib/mutate", () => ({ mutate: jest.fn() }));
const mutateMock = mutate as jest.Mock;

beforeEach(() => {
  mutateMock.mockReset();
  mutateMock.mockResolvedValue({ ok: true, data: undefined });
});

describe("UsersTable", () => {
  it("列出用户：状态、平台角色、详情链接；无角色显示占位", () => {
    renderAs(<UsersTable users={[user(), user({ id: "x", username: "bob", status: "DISABLED", platformRoles: [] })]} />);
    expect(screen.getByRole("link", { name: "alice" })).toHaveAttribute("href", "/users/22222222-2222-4222-8222-222222222222");
    expect(screen.getByText("平台运营")).toBeInTheDocument();
    expect(screen.getByText("已停用")).toBeInTheDocument();
    expect(screen.getAllByText("2026-01-02")).toHaveLength(2);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
  it("空列表提示", () => {
    renderAs(<UsersTable users={[]} />);
    expect(screen.getByText("没有符合条件的用户")).toBeInTheDocument();
  });
});

describe("UserActions 按权限显示", () => {
  it("USER_WRITE + ROLE_ASSIGN：全部操作", () => {
    renderAs(<UserActions user={user()} />);
    for (const n of ["编辑 alice", "角色 alice", "重置密码 alice", "停用 alice"]) expect(screen.getByRole("button", { name: n })).toBeInTheDocument();
  });
  it("已停用用户显示「启用」", () => {
    renderAs(<UserActions user={user({ status: "DISABLED" })} />);
    expect(screen.getByRole("button", { name: "启用 alice" })).toBeInTheDocument();
  });
  it("只有 USER_READ（审计员）：没有任何操作入口", () => {
    const { container } = renderAs(<UserActions user={user()} />, ["USER_READ", "TENANT_READ"]);
    expect(container).toBeEmptyDOMElement();
  });
  it("只有 USER_WRITE：无角色按钮；只有 ROLE_ASSIGN：只有角色按钮", () => {
    const { unmount } = renderAs(<UserActions user={user()} />, ["USER_WRITE"]);
    expect(screen.queryByRole("button", { name: /角色/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "编辑 alice" })).toBeInTheDocument();
    unmount();
    renderAs(<UserActions user={user()} />, ["ROLE_ASSIGN"]);
    expect(screen.getByRole("button", { name: "角色 alice" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /编辑|重置密码|停用/ })).not.toBeInTheDocument();
  });
});

describe("UserActions 对话框", () => {
  it("编辑资料 → PATCH /api/users/:id", async () => {
    renderAs(<UserActions user={user()} />);
    await userEvent.click(screen.getByRole("button", { name: "编辑 alice" }));
    const email = await screen.findByLabelText("邮箱");
    await userEvent.clear(email);
    await userEvent.type(email, "new@example.com");
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalledWith("PATCH", "/api/users/22222222-2222-4222-8222-222222222222", { username: "alice", email: "new@example.com", displayName: "Alice" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("重置密码 → PUT .../password；409/400 提示显示在框内", async () => {
    renderAs(<UserActions user={user()} />);
    await userEvent.click(screen.getByRole("button", { name: "重置密码 alice" }));
    await userEvent.type(await screen.findByLabelText("新密码"), "a-very-long-password");
    mutateMock.mockResolvedValueOnce({ ok: false, status: 400, message: "密码需至少 12 个字符，且不超过 72 字节" });
    await userEvent.click(screen.getByRole("button", { name: /^重置密码$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("密码需至少");
    expect(mutateMock).toHaveBeenCalledWith("PUT", "/api/users/22222222-2222-4222-8222-222222222222/password", { password: "a-very-long-password" });
  });

  it("编辑角色：回显已有角色，整体 PUT .../platform-roles", async () => {
    renderAs(<UserActions user={user({ platformRoles: ["PLATFORM_OPERATOR"] })} />);
    await userEvent.click(screen.getByRole("button", { name: "角色 alice" }));
    expect(await screen.findByLabelText(/平台运营/)).toBeChecked();
    await userEvent.click(screen.getByLabelText(/平台审计/));
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalledWith("PUT", "/api/users/22222222-2222-4222-8222-222222222222/platform-roles", { roles: ["PLATFORM_OPERATOR", "PLATFORM_AUDITOR"] }));
  });

  it("停用需确认 → PUT .../status DISABLED；启用 → ACTIVE", async () => {
    const { unmount } = renderAs(<UserActions user={user()} />);
    await userEvent.click(screen.getByRole("button", { name: "停用 alice" }));
    expect(await screen.findByText(/授权会被立即撤销/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "确认停用" }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalledWith("PUT", "/api/users/22222222-2222-4222-8222-222222222222/status", { status: "DISABLED" }));
    unmount();
    renderAs(<UserActions user={user({ status: "DISABLED" })} />);
    await userEvent.click(screen.getByRole("button", { name: "启用 alice" }));
    await userEvent.click(await screen.findByRole("button", { name: "确认启用" }));
    await waitFor(() => expect(mutateMock).toHaveBeenLastCalledWith("PUT", expect.any(String), { status: "ACTIVE" }));
  });

  it("取消关闭对话框", async () => {
    renderAs(<UserActions user={user()} />);
    await userEvent.click(screen.getByRole("button", { name: "停用 alice" }));
    await userEvent.click(await screen.findByRole("button", { name: "取消" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mutateMock).not.toHaveBeenCalled();
  });
});

describe("CreateUserDialog", () => {
  async function fill() {
    await userEvent.click(screen.getByRole("button", { name: "创建用户" }));
    await userEvent.type(await screen.findByLabelText("用户名"), "bob");
    await userEvent.type(screen.getByLabelText("邮箱"), "bob@example.com");
    await userEvent.type(screen.getByLabelText("显示名"), "Bob");
    await userEvent.type(screen.getByLabelText("初始密码"), "correct-horse-battery");
  }

  it("有 ROLE_ASSIGN：可勾选角色，提交含 platformRoles", async () => {
    renderAs(<CreateUserDialog canAssignRoles />);
    await fill();
    await userEvent.click(screen.getByLabelText(/平台管理员/));
    await userEvent.click(screen.getByRole("button", { name: "创建" }));
    await waitFor(() =>
      expect(mutateMock).toHaveBeenCalledWith("POST", "/api/users", {
        username: "bob",
        email: "bob@example.com",
        displayName: "Bob",
        password: "correct-horse-battery",
        platformRoles: ["PLATFORM_ADMIN"],
      }),
    );
  });

  it("无 ROLE_ASSIGN：不显示角色，请求不含 platformRoles；409 提示在框内", async () => {
    renderAs(<CreateUserDialog canAssignRoles={false} />, ["USER_WRITE"]);
    await fill();
    expect(screen.queryByText("平台角色")).not.toBeInTheDocument();
    mutateMock.mockResolvedValueOnce({ ok: false, status: 409, message: "用户名已被使用" });
    await userEvent.click(screen.getByRole("button", { name: "创建" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("用户名已被使用");
    expect(mutateMock.mock.calls[0][2]).not.toHaveProperty("platformRoles");
  });
});

describe("UserDetail", () => {
  it("显示资料、角色与所属租户（含链接）", () => {
    renderAs(<UserDetail user={user()} tenants={[tenant()]} />);
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    const section = screen.getByRole("region", { name: "所属租户" });
    expect(within(section).getByRole("link", { name: "Acme Corp" })).toHaveAttribute("href", "/tenants/33333333-3333-4333-8333-333333333333");
  });
  it("无租户提示；无 TENANT_READ（tenants=null）不显示该区块；无角色显示「无」", () => {
    const { unmount } = renderAs(<UserDetail user={user({ platformRoles: [] })} tenants={[]} />);
    expect(screen.getByText("该用户暂未加入任何租户")).toBeInTheDocument();
    expect(screen.getByText("无")).toBeInTheDocument();
    unmount();
    renderAs(<UserDetail user={user()} tenants={null} />);
    expect(screen.queryByText("所属租户")).not.toBeInTheDocument();
  });
});
