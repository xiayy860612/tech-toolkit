import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LogoutDialog } from "../logout-dialog";

const reply = (status: number, body: unknown = {}) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => body });

function setup() {
  const onOpenChange = jest.fn();
  const navigate = jest.fn();
  render(<LogoutDialog open onOpenChange={onOpenChange} navigate={navigate} />);
  return { onOpenChange, navigate };
}

beforeEach(() => {
  global.fetch = jest.fn();
});

describe("LogoutDialog", () => {
  it("是带标题标签的对话框，含取消与确认退出", () => {
    setup();
    const d = screen.getByRole("dialog", { name: "退出登录?" });
    expect(d).toHaveAccessibleName("退出登录?");
    expect(screen.getByRole("button", { name: "取消" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "确认退出" })).toBeInTheDocument();
  });

  it("取消关闭对话框且不发请求", async () => {
    const { onOpenChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("确认退出：POST /auth/logout 带 X-Requested-With，成功后整页跳转 redirectUrl", async () => {
    (global.fetch as jest.Mock).mockReturnValue(reply(200, { redirectUrl: "https://kc.test/logout?x=1" }));
    const { navigate } = setup();
    await userEvent.click(screen.getByRole("button", { name: "确认退出" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("https://kc.test/logout?x=1"));
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe("/auth/logout");
    expect(init.method).toBe("POST");
    expect(init.headers["X-Requested-With"]).toBe("platform-web");
  });

  it.each([
    ["403", () => reply(403)],
    ["503", () => reply(503)],
    ["网络失败", () => Promise.reject(new TypeError("net"))],
    ["响应缺 redirectUrl", () => reply(200, {})],
  ])("%s → 对话框内提示退出失败，保留对话框，可重试", async (_n, make) => {
    (global.fetch as jest.Mock).mockImplementationOnce(make).mockReturnValueOnce(reply(200, { redirectUrl: "/login" }));
    const { navigate, onOpenChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "确认退出" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("退出失败，请重试");
    expect(navigate).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByRole("button", { name: "确认退出" })).toBeEnabled();

    await userEvent.click(screen.getByRole("button", { name: "确认退出" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/login"));
  });
});
