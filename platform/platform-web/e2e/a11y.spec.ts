import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { idpControl, login } from "./support/helpers";

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(() => idpControl("reset"));

test("登录入口页无 serious/critical 违规", async ({ page }) => {
  await page.goto("/login");
  await expectNoSeriousViolations(page);
  await page.goto("/login?error=failed");
  await expectNoSeriousViolations(page);
});

test("首页与退出确认框无 serious/critical 违规", async ({ page }) => {
  await login(page);
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: /Alice Admin/ }).click();
  await page.getByRole("menuitem", { name: "退出登录" }).click();
  await expect(page.getByRole("dialog", { name: "退出登录?" })).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("键盘可完成：登录入口 → 登录 → 头像菜单 → 退出确认框", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
  await page.getByRole("link", { name: "使用 Keycloak 登录" }).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("用户名").focus();
  await page.keyboard.type("alice");
  await page.keyboard.press("Tab");
  await page.keyboard.type("alice-pw");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();

  await page.getByRole("button", { name: /Alice Admin/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "退出登录" })).toBeVisible();
  // 用方向键移动到「退出登录」（不假设菜单打开时焦点落在哪一项）
  const logout = page.getByRole("menuitem", { name: "退出登录" });
  for (let i = 0; i < 3 && !(await logout.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("ArrowDown");
  }
  await expect(logout).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "退出登录?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
