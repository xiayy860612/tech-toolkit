import { expect, test } from "@playwright/test";
import { IDP, idpControl, login, submitIdpForm } from "./support/helpers";

test.beforeEach(() => idpControl("reset"));

test("错误凭据停留在 IdP 登录表单并提示错误", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "使用 Keycloak 登录" }).click();
  await submitIdpForm(page, "alice", "wrong-pw");
  await expect(page.getByText("用户名或密码错误")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`^${IDP}/`));
  await expect(page.getByLabel("用户名")).toBeVisible();
});

test("未知账号同样停留在表单", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "使用 Keycloak 登录" }).click();
  await submitIdpForm(page, "mallory", "alice-pw");
  await expect(page.getByText("用户名或密码错误")).toBeVisible();
});

test("正确凭据登录后到首页并显示姓名；刷新与新标签页无需再登录（SC-001/002）", async ({ page, context }) => {
  await login(page);
  await expect(page.getByRole("button", { name: /Alice Admin/ })).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL("http://localhost:3100/");
  await expect(page.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();

  const tab = await context.newPage();
  await tab.goto("/");
  await expect(tab).toHaveURL("http://localhost:3100/");
  await expect(tab.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();
});

test("登录后回到进入前访问的页面（returnTo）", async ({ page }) => {
  await page.goto("/audit");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Faudit$/);
  await page.getByRole("link", { name: "使用 Keycloak 登录" }).click();
  await submitIdpForm(page);
  await expect(page).toHaveURL("http://localhost:3100/audit");
});
