import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FilterBar } from "@/components/common/filter-bar";
import { Field, FormDialog } from "@/components/common/form-dialog";
import { Forbidden } from "@/components/common/forbidden";
import { LoadError } from "@/components/common/load-error";
import { PageHeader } from "@/components/common/page-header";
import { Pager } from "@/components/common/pager";
import { StatusBadge } from "@/components/common/status-badge";

const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("StatusBadge / Forbidden / PageHeader", () => {
  it("状态文字；未知状态原样显示", () => {
    render(
      <>
        <StatusBadge status="ACTIVE" />
        <StatusBadge status="DISABLED" />
        <StatusBadge status="SUSPENDED" />
        <StatusBadge status="WEIRD" />
      </>,
    );
    expect(screen.getByText("启用")).toBeInTheDocument();
    expect(screen.getAllByText("已停用")).toHaveLength(2);
    expect(screen.getByText("WEIRD")).toBeInTheDocument();
  });
  it("Forbidden 是 alert，并说明 403", () => {
    render(<Forbidden what="用户" />);
    expect(screen.getByRole("alert")).toHaveTextContent("403");
    render(<Forbidden />);
  });
  it("PageHeader 标题、描述与操作", () => {
    render(<PageHeader title="用户" description="说明" actions={<button>新建</button>} />);
    expect(screen.getByRole("heading", { name: "用户" })).toBeInTheDocument();
    expect(screen.getByText("说明")).toBeInTheDocument();
    render(<PageHeader title="仅标题" />);
  });
});

describe("Pager", () => {
  const href = (p: number) => `/x?page=${p}`;
  it("首页：上一页禁用，下一页为链接", () => {
    render(<Pager page={0} size={20} total={45} hrefFor={href} />);
    expect(screen.getByText("共 45 条，第 1 / 3 页")).toBeInTheDocument();
    expect(screen.getByText("上一页")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "下一页" })).toHaveAttribute("href", "/x?page=1");
  });
  it("中间页与末页；空列表也是 1/1 页", () => {
    const { unmount } = render(<Pager page={1} size={20} total={45} hrefFor={href} />);
    expect(screen.getByRole("link", { name: "上一页" })).toHaveAttribute("href", "/x?page=0");
    expect(screen.getByRole("link", { name: "下一页" })).toBeInTheDocument();
    unmount();
    render(<Pager page={0} size={20} total={0} hrefFor={href} />);
    expect(screen.getByText("共 0 条，第 1 / 1 页")).toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

describe("FilterBar", () => {
  it("GET 表单，带回当前值", () => {
    render(<FilterBar q="bob" status="ACTIVE" statuses={[{ value: "ACTIVE", label: "启用" }]} placeholder="找" />);
    expect(screen.getByRole("search")).toHaveAttribute("method", "get");
    expect(screen.getByLabelText("关键字")).toHaveValue("bob");
    expect(screen.getByLabelText("状态")).toHaveValue("ACTIVE");
    expect(screen.getByRole("button", { name: "搜索" })).toBeInTheDocument();
  });
});

describe("LoadError", () => {
  it("显示提示，重试触发 router.refresh", async () => {
    refresh.mockClear();
    render(<LoadError message="服务暂时不可用" />);
    expect(screen.getByRole("alert")).toHaveTextContent("服务暂时不可用");
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(refresh).toHaveBeenCalled();
  });
});

describe("FormDialog", () => {
  beforeEach(() => refresh.mockClear());

  it("提交收集 FormData；成功关闭并刷新", async () => {
    const onSubmit = jest.fn().mockResolvedValue({ ok: true, data: undefined });
    const onOpenChange = jest.fn();
    render(
      <FormDialog open onOpenChange={onOpenChange} title="标题" submitLabel="保存" onSubmit={onSubmit}>
        <Field id="f" label="名称" hint="提示">
          <input id="f" name="name" defaultValue="x" />
        </Field>
      </FormDialog>,
    );
    expect(screen.getByText("填写后提交，操作会立即生效。")).toBeInTheDocument();
    expect(screen.getByText("提示")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect((onSubmit.mock.calls[0][0] as FormData).get("name")).toBe("x");
    expect(refresh).toHaveBeenCalled();
  });

  it("失败：role=alert 显示提示，不关闭、不刷新；取消会清除错误并关闭", async () => {
    const onSubmit = jest.fn().mockResolvedValue({ ok: false, status: 409, message: "用户名已被使用" });
    const onOpenChange = jest.fn();
    render(<FormDialog open onOpenChange={onOpenChange} title="标题" description="说明" submitLabel="保存" destructive onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("用户名已被使用");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
  });

  it("提交中按钮禁用", async () => {
    let finish!: (v: unknown) => void;
    const onSubmit = jest.fn(() => new Promise((r) => (finish = r)));
    render(<FormDialog open onOpenChange={() => {}} title="标题" submitLabel="保存" onSubmit={onSubmit as never} />);
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    finish({ ok: false, status: 400, message: "bad" });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
