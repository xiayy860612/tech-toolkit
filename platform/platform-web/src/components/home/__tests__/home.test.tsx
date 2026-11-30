import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CurrentUserProvider } from "@/components/shell/current-user";
import { Home } from "../home";

const ME = { sub: "u1", username: "alice", displayName: "Alice Admin", email: null, initial: "A" };
const json = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => body });

const renderHome = (onUnauthenticated = jest.fn()) =>
  render(
    <CurrentUserProvider onUnauthenticated={onUnauthenticated}>
      <Home />
    </CurrentUserProvider>,
  );

beforeEach(() => {
  global.fetch = jest.fn();
});

describe("Home", () => {
  it("显示欢迎语、指标卡片、趋势图、快捷操作、最近事件，并标注示例数据", async () => {
    (global.fetch as jest.Mock).mockReturnValue(json(ME));
    renderHome();
    expect(await screen.findByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith("/api/me", expect.objectContaining({ cache: "no-store" }));

    for (const label of ["注册应用", "用户总数", "活跃会话", "24 小时登录失败"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByText("1,248")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /近 7 日登录次数/ })).toBeInTheDocument();

    for (const a of ["新建用户", "注册应用", "查看审计日志"]) {
      expect(screen.getAllByRole("link", { name: new RegExp(a) }).length).toBeGreaterThan(0);
    }
    const table = screen.getByRole("table", { name: "最近登录事件" });
    for (const u of ["alice", "bob", "carol"]) expect(table).toHaveTextContent(u);

    expect(screen.getAllByText("示例数据").length).toBeGreaterThanOrEqual(4);
  });

  it("未加载完成时欢迎语不出现 undefined", () => {
    (global.fetch as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { container } = renderHome();
    expect(container.textContent).not.toContain("undefined");
    expect(screen.getByRole("heading", { name: /欢迎回来/ })).toBeInTheDocument();
  });

  it("/api/me 返回 503 时显示不可用提示与重试按钮，重试成功后恢复", async () => {
    (global.fetch as jest.Mock)
      .mockReturnValueOnce(json({ type: "about:blank", title: "x", status: 503, code: "service_unavailable" }, 503))
      .mockReturnValueOnce(json(ME));
    renderHome();
    expect(await screen.findByText("服务暂不可用，请稍后重试")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("网络错误同样显示不可用提示", async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new TypeError("network"));
    renderHome();
    expect(await screen.findByText("服务暂不可用，请稍后重试")).toBeInTheDocument();
  });

  it("/api/me 返回 401 时交给 onUnauthenticated（引导重新登录）", async () => {
    (global.fetch as jest.Mock).mockReturnValue(json({ status: 401, code: "session_expired" }, 401));
    const onUnauthenticated = jest.fn();
    renderHome(onUnauthenticated);
    await waitFor(() => expect(onUnauthenticated).toHaveBeenCalled());
  });
});
