import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { Shell } from "@/components/layout/shell";
import { ContentArea } from "@/components/layout/content-area";
import { CardGrid } from "@/components/layout/card-grid";
import { TableContainer } from "@/components/layout/table-container";
import { Sidebar } from "@/components/shell/sidebar";

jest.mock("next/navigation", () => ({ usePathname: () => "/" }));

const root = join(__dirname, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) {
      if (f !== "__tests__") walk(p, out);
    } else if (/\.(tsx?|css)$/.test(f) && !f.endsWith(".generated.ts")) out.push(p);
  }
  return out;
}

describe("布局结构约束（FR-016）", () => {
  it("Shell 根是 flex 容器，主列 min-w-0 且可伸缩", () => {
    const { getByTestId } = render(<Shell sidebar={<nav />} topbar={<header />}>x</Shell>);
    expect(getByTestId("shell-root").className).toMatch(/\bflex\b/);
    expect(getByTestId("shell-main").className).toMatch(/\bmin-w-0\b/);
    expect(getByTestId("shell-main").className).toMatch(/\bflex-1\b/);
  });

  it("导航栏是独立组件，宽度来自令牌且不收缩", () => {
    const { container } = render(<Sidebar />);
    const aside = container.querySelector("aside")!;
    expect(aside.className).toContain("w-[var(--sidebar-width)]");
    expect(aside.className).toMatch(/\bshrink-0\b/);
  });

  it("内容区有 max-width 并居中", () => {
    const { getByTestId } = render(<ContentArea>x</ContentArea>);
    const cls = getByTestId("content-area").className;
    expect(cls).toMatch(/\bmx-auto\b/);
    expect(cls).toContain("max-w-[var(--content-max-width)]");
    expect(read("src/styles/tokens.css")).toMatch(/--content-max-width:\s*1280px/);
  });

  it("卡片网格使用 auto-fit / minmax(220px, 1fr)", () => {
    const { getByTestId } = render(<CardGrid>x</CardGrid>);
    const cls = getByTestId("card-grid").className;
    expect(cls).toContain("repeat(auto-fit,minmax(220px,1fr))");
    expect(cls).toMatch(/\bgrid\b/);
  });

  it("表格放在 overflow-x:auto 容器里", () => {
    const { getByTestId } = render(<TableContainer>x</TableContainer>);
    expect(getByTestId("table-container").className).toMatch(/\boverflow-x-auto\b/);
  });

  it("(shell) layout 由独立组件组合，首页用它们而不是内联布局", () => {
    const layout = read("src/app/(shell)/layout.tsx");
    for (const c of ["Shell", "ContentArea", "Sidebar"]) expect(layout).toContain(`<${c}`);
    expect(read("src/components/home/stat-cards.tsx")).toContain("<CardGrid");
    expect(read("src/components/home/recent-events.tsx")).toContain("<TableContainer");
  });

  it("样式与组件中没有写死的整页宽度", () => {
    const bad = [
      /(?<![\w-])w-\[\d{3,4}px\]/, // w-[1440px]
      /min-w-\[\d{3,4}px\]/, // min-w-[1280px]
      /(?<![\w-])(?:min-)?width:\s*\d{3,4}px/, // width: 1440px / min-width: 1280px
      /style=\{\{[^}]*width:\s*\d{3,4}\b/, // style={{ width: 1440 }}
    ];
    const hits: string[] = [];
    for (const file of walk(join(root, "src")).filter((f) => !f.includes("/components/ui/"))) {
      const text = readFileSync(file, "utf8");
      for (const re of bad) if (re.test(text)) hits.push(`${file}: ${re}`);
    }
    expect(hits).toEqual([]);
  });
});
