import { render, screen } from "@testing-library/react";
import { Sidebar } from "../sidebar";

let pathname = "/";
jest.mock("next/navigation", () => ({ usePathname: () => pathname }));

describe("Sidebar", () => {
  it("包含三个分组，当前页标记 aria-current", () => {
    pathname = "/";
    render(<Sidebar />);
    for (const g of ["概览", "身份与访问", "运维"]) expect(screen.getByText(g)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /仪表盘/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /审计日志/ })).not.toHaveAttribute("aria-current");
  });

  it("子路径下父项激活", () => {
    pathname = "/users/42";
    render(<Sidebar />);
    expect(screen.getByRole("link", { name: /用户/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /仪表盘/ })).not.toHaveAttribute("aria-current");
  });
});
