import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UserMenu } from "../user-menu";

const user = { displayName: "Alice Admin", username: "alice", initial: "A" };

describe("UserMenu", () => {
  it("头像按钮有 aria-haspopup，显示首字与用户名", () => {
    render(<UserMenu user={user} />);
    const btn = screen.getByRole("button", { name: /Alice Admin/ });
    expect(btn).toHaveAttribute("aria-haspopup", "menu");
    expect(screen.getByTestId("avatar")).toHaveTextContent("A");
  });

  it("键盘可打开，菜单含个人资料与退出登录", async () => {
    render(<UserMenu user={user} />);
    screen.getByRole("button", { name: /Alice Admin/ }).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("menuitem", { name: "个人资料" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "退出登录" })).toBeInTheDocument();
  });

  it("点击退出登录打开确认对话框", async () => {
    render(<UserMenu user={user} />);
    await userEvent.click(screen.getByRole("button", { name: /Alice Admin/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "退出登录" }));
    expect(await screen.findByRole("dialog", { name: "退出登录?" })).toBeInTheDocument();
  });

  it("用户未加载时不渲染 undefined", () => {
    const { container } = render(<UserMenu user={null} />);
    expect(container.textContent).not.toContain("undefined");
    expect(screen.getByTestId("avatar")).toHaveTextContent("?");
  });
});
