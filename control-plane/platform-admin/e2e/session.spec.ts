import { expect, test } from "@playwright/test";
import { loginAs, tmControl } from "./support/helpers";

test.beforeEach(() => tmControl("reset"));

test("access token（10 秒）过期后透明续期：会话不中断", async ({ page }) => {
  await loginAs(page, "admin", /\/users$/);
  await page.waitForTimeout(11_000); // 超过 access token 有效期，下一次请求触发 refresh（轮换）
  await page.reload();
  await expect(page.getByRole("heading", { name: "用户", exact: true })).toBeVisible();
  await page.waitForTimeout(11_000);
  await page.getByRole("link", { name: "租户" }).click(); // 再次续期（旧 refresh token 已作废，必须用新的）
  await expect(page.getByRole("heading", { name: "租户", exact: true })).toBeVisible();
});

test("授权被撤销后：页内操作弹出「登录已过期」，重新登录回到当前页", async ({ page }) => {
  await loginAs(page, "admin", /\/users$/);
  await tmControl("revoke-all"); // access 与 refresh 全部失效
  await page.getByRole("button", { name: "停用 operator" }).click();
  await page.getByRole("button", { name: "确认停用" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("登录已过期");
  await dialog.getByRole("link", { name: "重新登录" }).click();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fusers$/);
});

test("授权被撤销后：刷新受保护页回到登录页", async ({ page }) => {
  await loginAs(page, "admin", /\/users$/);
  await tmControl("revoke-all");
  await page.goto("/users");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fusers$/);
});

test("用户被停用后其会话立即失效", async ({ page, browser }) => {
  await loginAs(page, "operator", /\/users$/);
  const adminCtx = await browser.newContext({ baseURL: "http://localhost:3100" });
  const admin = await adminCtx.newPage();
  await loginAs(admin, "admin", /\/users$/);
  await admin.getByRole("button", { name: "停用 operator" }).click();
  await admin.getByRole("button", { name: "确认停用" }).click();
  await expect(admin.getByRole("row", { name: /operator/ })).toContainText("已停用");
  await adminCtx.close();

  await page.goto("/users");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fusers$/);
});
