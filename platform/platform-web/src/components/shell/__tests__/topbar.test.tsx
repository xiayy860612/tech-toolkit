import { render, screen } from "@testing-library/react";
import { Topbar } from "../topbar";

describe("Topbar", () => {
  it("显示 displayName 与头像首字", () => {
    render(<Topbar user={{ displayName: "Alice Admin", username: "alice", initial: "A" }} />);
    expect(screen.getByText("Alice Admin")).toBeInTheDocument();
    expect(screen.getByTestId("avatar")).toHaveTextContent("A");
  });

  it("缺 displayName 时用用户名，且不出现 undefined", () => {
    const { container } = render(<Topbar user={{ username: "alice" }} />);
    expect(screen.getByText("alice")).toBeInTheDocument();
    expect(screen.getByTestId("avatar")).toHaveTextContent("A");
    expect(container.textContent).not.toContain("undefined");
  });

  it("头像首字缺省时取名字第一个字符", () => {
    render(<Topbar user={{ displayName: "张三" }} />);
    expect(screen.getByTestId("avatar")).toHaveTextContent("张");
  });

  it("用户未加载时不渲染 undefined，仍有搜索框与通知按钮（带 aria-label）", () => {
    const { container } = render(<Topbar user={null} />);
    expect(container.textContent).not.toContain("undefined");
    expect(screen.getByRole("searchbox", { name: "搜索" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "通知" })).toBeInTheDocument();
  });

  it("名字与用户名都为空时头像用占位符", () => {
    render(<Topbar user={{}} />);
    expect(screen.getByTestId("avatar")).toHaveTextContent("?");
  });
});
