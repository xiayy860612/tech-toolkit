import { act, render, screen } from "@testing-library/react";
import { SessionExpiredDialog } from "@/components/shell/session-expired-dialog";
import { apiFetch } from "@/lib/api-client";

const reply = (status: number, body: unknown = {}) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => {
  global.fetch = jest.fn();
  window.history.pushState({}, "", "/users?page=2");
});

describe("apiFetch 与 SessionExpiredDialog", () => {
  it.each(["session_expired", "unauthenticated"])("API 返回 401(%s) 时显示登录已过期提示与重新登录入口", async (code) => {
    (global.fetch as jest.Mock).mockReturnValue(reply(401, { status: 401, code }));
    render(<SessionExpiredDialog />);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await act(async () => {
      await apiFetch("/api/me");
    });
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("登录已过期，请重新登录");
    expect(screen.getByRole("link", { name: "重新登录" })).toHaveAttribute(
      "href",
      `/auth/login?returnTo=${encodeURIComponent("/users?page=2")}`,
    );
    // 不显示技术性细节
    expect(dialog.textContent).not.toMatch(/401|session_expired|unauthenticated|problem/i);
  });

  it("提示框打开后焦点落在可键盘操作的重新登录链接上", async () => {
    (global.fetch as jest.Mock).mockReturnValue(reply(401));
    render(<SessionExpiredDialog />);
    await act(async () => {
      await apiFetch("/api/me");
    });
    await screen.findByRole("alertdialog");
    expect(screen.getByRole("link", { name: "重新登录" })).toHaveFocus();
  });

  it("非 401 响应（200、503）原样返回，不弹提示", async () => {
    render(<SessionExpiredDialog />);
    (global.fetch as jest.Mock).mockReturnValueOnce(reply(503)).mockReturnValueOnce(reply(200, { a: 1 }));
    expect((await apiFetch("/api/me")).status).toBe(503);
    expect((await apiFetch("/api/me")).status).toBe(200);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("带 no-store 调用 fetch 并透传 init", async () => {
    (global.fetch as jest.Mock).mockReturnValue(reply(200));
    await apiFetch("/api/x", { method: "POST" });
    expect(global.fetch).toHaveBeenCalledWith("/api/x", expect.objectContaining({ method: "POST", cache: "no-store" }));
  });

  it("卸载后不再响应 401", async () => {
    (global.fetch as jest.Mock).mockReturnValue(reply(401));
    const { unmount } = render(<SessionExpiredDialog />);
    unmount();
    await apiFetch("/api/me");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
