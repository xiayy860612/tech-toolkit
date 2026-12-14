import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddMemberDialog } from "@/components/tenants/add-member-dialog";
import { MembersPanel } from "@/components/tenants/members-panel";
import { TenantActions } from "@/components/tenants/tenant-actions";
import { CreateTenantDialog } from "@/components/tenants/tenant-dialogs";
import { TenantDetail } from "@/components/tenants/tenant-detail";
import { TenantsTable } from "@/components/tenants/tenants-table";
import { apiFetch } from "@/lib/api-client";
import { mutate } from "@/lib/mutate";
import { member, renderAs, tenant, user } from "../support/ui";

jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock("@/lib/mutate", () => ({ mutate: jest.fn() }));
jest.mock("@/lib/api-client", () => ({ apiFetch: jest.fn() }));
const mutateMock = mutate as jest.Mock;
const apiFetchMock = apiFetch as jest.Mock;
const T = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  mutateMock.mockReset();
  mutateMock.mockResolvedValue({ ok: true, data: undefined });
  apiFetchMock.mockReset();
});

describe("TenantsTable / TenantDetail", () => {
  it("列出租户与详情链接；空列表提示", () => {
    const { unmount } = renderAs(<TenantsTable tenants={[tenant(), tenant({ id: "x", slug: "gone", name: "Gone", status: "SUSPENDED" })]} />);
    expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttribute("href", `/tenants/${T}`);
    expect(screen.getByText("已停用")).toBeInTheDocument();
    unmount();
    renderAs(<TenantsTable tenants={[]} />);
    expect(screen.getByText("没有符合条件的租户")).toBeInTheDocument();
  });
  it("详情显示字段", () => {
    renderAs(<TenantDetail tenant={tenant()} />);
    expect(screen.getByText("acme")).toBeInTheDocument();
    expect(screen.getByText("2026-02-03")).toBeInTheDocument();
  });
});

describe("TenantActions", () => {
  it("无 TENANT_WRITE（审计员）不渲染", () => {
    const { container } = renderAs(<TenantActions tenant={tenant()} />, ["TENANT_READ"]);
    expect(container).toBeEmptyDOMElement();
  });
  it("编辑名称 → PATCH；slug 不可改", async () => {
    renderAs(<TenantActions tenant={tenant()} />);
    await userEvent.click(screen.getByRole("button", { name: "编辑 acme" }));
    const name = await screen.findByLabelText("租户名称");
    await userEvent.clear(name);
    await userEvent.type(name, "Acme 2");
    expect(screen.queryByLabelText("Slug")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalledWith("PATCH", `/api/tenants/${T}`, { name: "Acme 2" }));
  });
  it("停用确认 → SUSPENDED；已停用 → 启用 → ACTIVE", async () => {
    const { unmount } = renderAs(<TenantActions tenant={tenant()} />);
    await userEvent.click(screen.getByRole("button", { name: "停用 acme" }));
    await userEvent.click(await screen.findByRole("button", { name: "确认停用" }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalledWith("PUT", `/api/tenants/${T}/status`, { status: "SUSPENDED" }));
    unmount();
    renderAs(<TenantActions tenant={tenant({ status: "SUSPENDED" })} />);
    await userEvent.click(screen.getByRole("button", { name: "启用 acme" }));
    await userEvent.click(await screen.findByRole("button", { name: "确认启用" }));
    await waitFor(() => expect(mutateMock).toHaveBeenLastCalledWith("PUT", expect.any(String), { status: "ACTIVE" }));
    await userEvent.click(screen.getByRole("button", { name: "编辑 acme" }));
    await userEvent.click(await screen.findByRole("button", { name: "取消" }));
  });
});

describe("CreateTenantDialog", () => {
  it("提交 slug 与名称；409 在框内显示", async () => {
    renderAs(<CreateTenantDialog />);
    await userEvent.click(screen.getByRole("button", { name: "创建租户" }));
    await userEvent.type(await screen.findByLabelText("Slug"), "new-co");
    await userEvent.type(screen.getByLabelText("租户名称"), "New Co");
    mutateMock.mockResolvedValueOnce({ ok: false, status: 409, message: "slug 已被使用" });
    await userEvent.click(screen.getByRole("button", { name: "创建" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("slug 已被使用");
    expect(mutateMock).toHaveBeenCalledWith("POST", "/api/tenants", { slug: "new-co", name: "New Co" });
  });
});

describe("MembersPanel", () => {
  it("OPERATOR：显示添加与移除；移除需确认 → DELETE", async () => {
    renderAs(<MembersPanel tenantId={T} members={[member()]} />);
    expect(screen.getByRole("button", { name: "添加成员" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "alice" })).toHaveAttribute("href", "/users/22222222-2222-4222-8222-222222222222");
    await userEvent.click(screen.getByRole("button", { name: "移除 alice" }));
    await userEvent.click(await screen.findByRole("button", { name: "确认移除" }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalledWith("DELETE", `/api/tenants/${T}/members/22222222-2222-4222-8222-222222222222`));
  });
  it("审计员（只读）：没有添加/移除入口；无 USER_READ 时不显示添加", () => {
    const { unmount } = renderAs(<MembersPanel tenantId={T} members={[member()]} />, ["TENANT_READ"]);
    expect(screen.queryByRole("button", { name: /添加成员|移除/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "操作" })).not.toBeInTheDocument();
    unmount();
    renderAs(<MembersPanel tenantId={T} members={[]} />, ["MEMBER_WRITE"]);
    expect(screen.queryByRole("button", { name: "添加成员" })).not.toBeInTheDocument();
    expect(screen.getByText("该租户还没有成员")).toBeInTheDocument();
  });
  it("取消移除不发请求", async () => {
    renderAs(<MembersPanel tenantId={T} members={[member()]} />);
    await userEvent.click(screen.getByRole("button", { name: "移除 alice" }));
    await userEvent.click(await screen.findByRole("button", { name: "取消" }));
    expect(mutateMock).not.toHaveBeenCalled();
  });
});

describe("AddMemberDialog", () => {
  const found = (items: unknown[]) => ({ ok: true, json: async () => ({ items }) });

  it("搜索启用用户 → 选择 → POST members；成功关闭", async () => {
    apiFetchMock.mockResolvedValue(found([user(), user({ id: "u2", username: "bob", displayName: "Bob" })]));
    renderAs(<AddMemberDialog tenantId={T} />);
    await userEvent.click(screen.getByRole("button", { name: "添加成员" }));
    await userEvent.type(await screen.findByLabelText("搜索用户"), "al{Enter}");
    expect(apiFetchMock).toHaveBeenCalledWith("/api/users?q=al&status=ACTIVE&size=10");
    await userEvent.click(await screen.findByRole("radio", { name: /^alice/ }));
    await userEvent.click(screen.getByRole("button", { name: /^添加$/ }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalledWith("POST", `/api/tenants/${T}/members`, { userId: "22222222-2222-4222-8222-222222222222" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("未选择用户提交 → 提示；无匹配结果提示；点击搜索按钮也可搜索", async () => {
    apiFetchMock.mockResolvedValue(found([]));
    renderAs(<AddMemberDialog tenantId={T} />);
    await userEvent.click(screen.getByRole("button", { name: "添加成员" }));
    await userEvent.click(await screen.findByRole("button", { name: /^添加$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("请先选择");
    await userEvent.type(screen.getByLabelText("搜索用户"), "zz");
    await userEvent.click(screen.getByRole("button", { name: "搜索" }));
    expect(await screen.findByText("没有匹配的启用用户")).toBeInTheDocument();
    expect(mutateMock).not.toHaveBeenCalled();
  });

  it("搜索失败提示；409（重复成员 / 租户已停用）在框内显示；关闭后重置", async () => {
    apiFetchMock.mockResolvedValueOnce({ ok: false });
    renderAs(<AddMemberDialog tenantId={T} />);
    await userEvent.click(screen.getByRole("button", { name: "添加成员" }));
    await userEvent.type(await screen.findByLabelText("搜索用户"), "a");
    await userEvent.click(screen.getByRole("button", { name: "搜索" }));
    expect(await screen.findByText("搜索失败，请重试")).toBeInTheDocument();
    apiFetchMock.mockResolvedValueOnce(found([user()]));
    await userEvent.click(screen.getByRole("button", { name: "搜索" }));
    await userEvent.click(await screen.findByRole("radio", { name: /^alice/ }));
    mutateMock.mockResolvedValueOnce({ ok: false, status: 409, message: "该用户已是此租户成员" });
    await userEvent.click(screen.getByRole("button", { name: /^添加$/ }));
    expect(await screen.findByText("该用户已是此租户成员")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    await userEvent.click(screen.getByRole("button", { name: "添加成员" }));
    expect(await screen.findByLabelText("搜索用户")).toHaveValue("");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("搜索请求异常也提示", async () => {
    apiFetchMock.mockRejectedValue(new Error("net"));
    renderAs(<AddMemberDialog tenantId={T} />);
    await userEvent.click(screen.getByRole("button", { name: "添加成员" }));
    await userEvent.click(await screen.findByRole("button", { name: "搜索" }));
    expect(await screen.findByText("搜索失败，请重试")).toBeInTheDocument();
  });
});
