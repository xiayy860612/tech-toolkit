import { expect, test } from "@playwright/test";
import { WIDTHS, idpControl, login, noHorizontalOverflow, submitIdpForm } from "./support/helpers";

for (const width of WIDTHS) {
  test.describe(`宽度 ${width}`, () => {
    test.use({ viewport: { width, height: 900 } });
    test.beforeEach(() => idpControl("reset"));

    test("登录入口页可见且无横向滚动", async ({ page }) => {
      await page.goto("/login");
      await expect(page.getByRole("heading", { name: "登录管理后台" })).toBeVisible();
      await expect(page.getByRole("link", { name: "使用 Keycloak 登录" })).toBeVisible();
      await noHorizontalOverflow(page);
    });

    test("未登录访问受保护页停在 /login，不自动跳转；登录后回到原页面", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
      await page.waitForTimeout(500);
      await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
      await expect(page.getByText("选择登录方式")).toBeVisible();
      await noHorizontalOverflow(page);
      await page.getByRole("link", { name: "使用 Keycloak 登录" }).click();
      await submitIdpForm(page);
      await expect(page).toHaveURL("http://localhost:3100/");
      await expect(page.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();
      await page.goto("/login");
      await expect(page).toHaveURL(/\/$/); // 已登录访问 /login 回到首页
    });

    test("首页、头像菜单、退出确认框可见可点且无横向滚动", async ({ page }) => {
      await login(page);
      await expect(page.getByRole("navigation", { name: "主导航" })).toBeVisible();
      await expect(page.getByRole("img", { name: /近 7 日登录次数/ })).toBeVisible();
      await expect(page.getByRole("table", { name: "最近登录事件" })).toBeVisible();
      await expect(page.getByRole("link", { name: /新建用户/ })).toBeVisible();
      await noHorizontalOverflow(page);

      // 内容区居中且不超过 max-width
      const box = await page.getByTestId("content-area").boundingBox();
      expect(box!.width).toBeLessThanOrEqual(1280);

      await page.getByRole("button", { name: /Alice Admin/ }).click();
      await expect(page.getByRole("menuitem", { name: "退出登录" })).toBeVisible();
      await page.getByRole("menuitem", { name: "退出登录" }).click();
      const dialog = page.getByRole("dialog", { name: "退出登录?" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("button", { name: "取消" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "确认退出" })).toBeVisible();
      const dbox = await dialog.boundingBox();
      expect(dbox!.width).toBeLessThanOrEqual(400);
      await noHorizontalOverflow(page);
      await dialog.getByRole("button", { name: "取消" }).click();
      await expect(dialog).toBeHidden();
    });
  });
}
