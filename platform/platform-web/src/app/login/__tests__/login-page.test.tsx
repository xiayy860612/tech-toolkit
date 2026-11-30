import { render, screen } from "@testing-library/react";
import LoginPage from "../page";

const renderPage = async (error?: string) =>
  render(await LoginPage({ searchParams: Promise.resolve(error === undefined ? {} : { error }) }));

describe("登录入口页", () => {
  it("显示品牌区与 Keycloak 登录按钮（整页跳转 /auth/login），无错误提示", async () => {
    await renderPage();
    expect(screen.getByText("统一管理身份、应用与访问权限")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "登录管理后台" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "使用 Keycloak 登录" })).toHaveAttribute("href", "/auth/login");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["request_expired", "登录请求已失效，请重新登录"],
    ["cancelled", "你已取消登录"],
    ["idp_unavailable", "登录服务暂时不可用，请稍后重试"],
    ["failed", "登录失败，请重试"],
  ])("?error=%s 显示中文提示与重新登录按钮", async (code, message) => {
    await renderPage(code);
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("link", { name: "重新登录" })).toHaveAttribute("href", "/auth/login");
  });

  it("未知 error 值按 failed 处理，不回显原始值", async () => {
    await renderPage("<script>x</script>");
    expect(screen.getByRole("alert")).toHaveTextContent("登录失败，请重试");
    expect(screen.queryByText(/script/)).not.toBeInTheDocument();
  });
});
