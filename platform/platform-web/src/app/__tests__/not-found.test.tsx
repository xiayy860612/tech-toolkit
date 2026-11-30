import { render, screen } from "@testing-library/react";
import NotFound from "../(shell)/not-found";
import CatchAll from "../(shell)/[...slug]/page";

jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

describe("已登录用户的不存在页面", () => {
  it("显示页面不存在与回首页入口", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: "页面不存在" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "返回首页" })).toHaveAttribute("href", "/");
  });

  it("(shell) 下的兜底路由触发 notFound（先经过登录守卫）", () => {
    expect(() => CatchAll()).toThrow("NEXT_NOT_FOUND");
  });
});
