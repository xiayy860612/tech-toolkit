import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { loginAs, tmControl } from "./support/helpers";

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(() => tmControl("reset"));

test("登录页无 serious/critical 违规", async ({ page }) => {
  await page.goto("/login");
  await expectNoSeriousViolations(page);
  await page.goto("/login?error=failed");
  await expectNoSeriousViolations(page);
});

test("用户页、创建对话框、租户页、租户详情、退出确认框无 serious/critical 违规", async ({ page }) => {
  await loginAs(page, "admin", /\/users$/);
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "创建用户" }).click();
  await expect(page.getByRole("dialog", { name: "创建用户" })).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "租户" }).click();
  await page.getByRole("button", { name: "创建租户" }).click();
  await page.getByLabel("Slug").fill("a11y-co");
  await page.getByLabel("租户名称").fill("A11y Co");
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(page.getByRole("row", { name: /a11y-co/ })).toBeVisible();
  await expectNoSeriousViolations(page);

  await page.getByRole("link", { name: "A11y Co" }).click();
  await page.getByRole("button", { name: "添加成员" }).click();
  await expect(page.getByRole("dialog", { name: "添加成员" })).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.keyboard.press("Escape");
  await expectNoSeriousViolations(page);

  await page.getByRole("button", { name: /Admin User/ }).click();
  await page.getByRole("menuitem", { name: "退出登录" }).click();
  await expect(page.getByRole("dialog", { name: "退出登录?" })).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("键盘可完成：登录 → 创建租户（Tab 与 Enter）→ 头像菜单 → 退出确认框", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "登录", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("用户名或邮箱").focus();
  await page.keyboard.type("admin");
  await page.keyboard.press("Tab");
  await page.keyboard.type("admin-password-1");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/users$/);

  await page.getByRole("link", { name: "租户" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "创建租户" }).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Slug").focus();
  await page.keyboard.type("kbd-co");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Keyboard Co");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("row", { name: /kbd-co/ })).toBeVisible();

  await page.getByRole("button", { name: /Admin User/ }).focus();
  await page.keyboard.press("Enter");
  const logout = page.getByRole("menuitem", { name: "退出登录" });
  await expect(logout).toBeVisible();
  for (let i = 0; i < 3 && !(await logout.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "退出登录?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
