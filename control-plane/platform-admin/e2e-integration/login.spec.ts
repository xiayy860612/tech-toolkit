import { expect, test } from "@playwright/test";
import { IT } from "../playwright.integration.config";
import { ADMIN, createUser, loginAs, loginAsAdmin, newSession, submitLoginForm, uniq } from "./support/helpers";

test("错误密码停留在 tenant-manager 登录页并给出统一提示；正确凭据进入后台", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await submitLoginForm(page, ADMIN.username, "definitely-wrong-password");
  await expect(page).toHaveURL(new RegExp(`^${IT.tm}/login`));
  await expect(page.getByText(/错误/)).toBeVisible();

  // 不存在的账号与错误密码提示一致（不泄露账号是否存在）
  const wrong = await page.getByText(/错误/).first().innerText();
  await submitLoginForm(page, `nobody-${uniq()}`, "definitely-wrong-password");
  await expect(page.getByText(/错误/).first()).toHaveText(wrong);

  await submitLoginForm(page, ADMIN.username, ADMIN.password);
  await expect(page).toHaveURL(/\/users$/);
});

test("邮箱登录（大小写不敏感）；浏览器只持有 HttpOnly 会话 cookie，不含令牌", async ({ page, context }) => {
  await loginAs(page, "IT-Admin@Example.COM", ADMIN.password, /\/users$/);
  const cookies = (await context.cookies()).filter((c) => c.domain === "localhost");
  expect(cookies.length).toBeGreaterThan(0);
  const session = cookies.find((c) => c.name.startsWith("pa_") && c.name !== "pa_login");
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe("Lax");
  for (const c of cookies) expect(c.value).not.toMatch(/^eyJ/); // 不是 JWT
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(storage).not.toMatch(/eyJ|access_token|refresh_token/);
});

test("退出：回到登录页，再次登录需要重新输入凭据", async ({ page }) => {
  await loginAsAdmin(page);
  await page.getByRole("button", { name: /Administrator|it-admin/i }).first().click();
  await page.getByRole("menuitem", { name: /退出登录/ }).click();
  await page.getByRole("button", { name: "确认退出" }).click();
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);

  await page.goto("/users");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fusers$/);
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`^${IT.tm}/login`)); // 没有被静默登录
});

test("连续输错密码后账号被锁定：即使密码正确也无法登录", async ({ page, browser }) => {
  const admin = await newSession(browser, ADMIN.username, ADMIN.password, /\/users$/);
  const name = `lock-${uniq()}`;
  await createUser(admin.page, { username: name, password: "lock-user-password-1" });
  await admin.context.close();

  await page.goto("/");
  await page.getByRole("link", { name: "登录", exact: true }).click();
  for (let i = 0; i < 5; i++) await submitLoginForm(page, name, "wrong-password-value");
  await submitLoginForm(page, name, "lock-user-password-1");
  await expect(page).toHaveURL(new RegExp(`^${IT.tm}/login`));
  await expect(page.getByText(/错误/).first()).toBeVisible();
});
