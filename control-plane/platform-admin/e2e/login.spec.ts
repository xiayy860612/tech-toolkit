import { expect, test } from "@playwright/test";
import { ACCOUNTS, TM, loginAs, submitLoginForm, tmControl } from "./support/helpers";

test.beforeEach(() => tmControl("reset"));

test("错误凭据停留在 tenant-manager 登录页并提示（不区分账号与密码）", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await submitLoginForm(page, "admin", "wrong-password");
  await expect(page).toHaveURL(new RegExp(`^${TM}/`));
  await expect(page.getByRole("alert")).toHaveText("用户名或密码错误");
  await submitLoginForm(page, "nobody", "whatever-password");
  await expect(page.getByRole("alert")).toHaveText("用户名或密码错误");
});

test("登录成功落到 /users；刷新与新标签页保持登录；会话 cookie 是 HttpOnly 且不含令牌", async ({ page, context }) => {
  await loginAs(page, "admin", /\/users$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "用户", exact: true })).toBeVisible();

  const second = await context.newPage();
  await second.goto("/tenants");
  await expect(second.getByRole("heading", { name: "租户", exact: true })).toBeVisible();

  const cookies = await context.cookies();
  const sid = cookies.find((c) => c.name === "pa_sid")!;
  expect(sid.httpOnly).toBe(true);
  expect(sid.sameSite).toBe("Lax");
  expect(sid.value).not.toMatch(/^(at|rt)-|\./); // 不透明 id，不是令牌
  expect(await page.evaluate(() => document.cookie)).not.toContain("pa_sid");
  expect(await page.content()).not.toMatch(/at-[0-9a-f]{8}|rt-[0-9a-f]{8}|id_token|client_secret/);
});

test("登录后回到原来要访问的页面（returnTo）", async ({ page }) => {
  await page.goto("/tenants");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ftenants$/);
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await submitLoginForm(page, ACCOUNTS.admin.username, ACCOUNTS.admin.password);
  await expect(page).toHaveURL(/\/tenants$/);
});

test("退出：回到 /login；后退与直接访问被拦；再次登录需要输入凭据", async ({ page }) => {
  await loginAs(page, "admin");
  await page.getByRole("button", { name: /Admin User/ }).click();
  await page.getByRole("menuitem", { name: "退出登录" }).click();
  await page.getByRole("button", { name: "确认退出" }).click();
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
  await page.goBack();
  await page.goto("/users");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fusers$/);
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await expect(page.getByLabel("用户名或邮箱")).toBeVisible(); // tenant-manager 的登录会话已结束，必须重新输入
});

test("非法 returnTo（开放重定向）被忽略", async ({ page }) => {
  await page.goto("/login?returnTo=//evil.example");
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await submitLoginForm(page, ACCOUNTS.admin.username, ACCOUNTS.admin.password);
  await expect(page).toHaveURL(/localhost:3100\/users$/);
});
