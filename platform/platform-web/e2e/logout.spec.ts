import { expect, test } from "@playwright/test";
import { IDP, idpControl, login, submitIdpForm } from "./support/helpers";

test.beforeEach(() => idpControl("reset"));

test("确认退出后落在 /login；后退与直接访问被引导到登录页；再次登录需重新输入凭据（SC-003）", async ({ page }) => {
  await login(page);

  await page.getByRole("button", { name: /Alice Admin/ }).click();
  await page.getByRole("menuitem", { name: "退出登录" }).click();
  await page.getByRole("dialog", { name: "退出登录?" }).getByRole("button", { name: "确认退出" }).click();

  // 落在 Platform 的专门登录页，而不是直接到 IdP
  await expect(page).toHaveURL(/^http:\/\/localhost:3100\/login\?returnTo=%2F$/);
  await expect(page.getByRole("heading", { name: "登录管理后台" })).toBeVisible();

  // 后退：不能看到受保护内容
  await page.goBack();
  await expect(page).toHaveURL(/\/login\?returnTo=%2F/);
  await expect(page.getByRole("heading", { name: /欢迎回来/ })).toHaveCount(0);

  // 直接访问受保护页
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
  await page.goto("/audit");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Faudit$/);

  // 再次登录需要重新输入凭据（IdP 会话已结束，表单再次出现）
  await page.getByRole("link", { name: "使用 Keycloak 登录" }).click();
  await expect(page).toHaveURL(new RegExp(`^${IDP}/`));
  await expect(page.getByLabel("用户名")).toBeVisible();
  await submitIdpForm(page);
  await expect(page).toHaveURL("http://localhost:3100/audit");
});

test("退出请求失败时保留登录状态并提示重试", async ({ page }) => {
  await login(page);
  await page.route("**/auth/logout", (route) => route.fulfill({ status: 503, contentType: "application/problem+json", body: "{}" }));
  await page.getByRole("button", { name: /Alice Admin/ }).click();
  await page.getByRole("menuitem", { name: "退出登录" }).click();
  const dialog = page.getByRole("dialog", { name: "退出登录?" });
  await dialog.getByRole("button", { name: "确认退出" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("退出失败，请重试");
  await page.unroute("**/auth/logout");
  await page.reload();
  await expect(page.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();
});
