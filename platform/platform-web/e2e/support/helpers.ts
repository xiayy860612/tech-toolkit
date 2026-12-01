import { expect, type Page } from "@playwright/test";

export const WIDTHS = [1280, 1440, 1920] as const;
/** 假 IdP 的固定测试账号（仅测试用） */
export const USER = "alice";
export const PASSWORD = "alice-pw";
export const IDP = "http://localhost:4010";
export const SERVICE = "http://localhost:4020";

/** 在假 IdP 的登录表单提交凭据 */
export async function submitIdpForm(page: Page, username = USER, password = PASSWORD) {
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
}

/** 假 IdP 的测试控制端点（reset / end-sessions / unavailable?on=1|0） */
export async function idpControl(path: string) {
  const res = await fetch(`${IDP}/__test/${path}`, { method: "POST" });
  expect(res.ok).toBe(true);
}

/** 假 platform-service 的测试控制端点（expire-idle：把所有会话的"上次活动"推到很早以前） */
export async function serviceControl(path: string) {
  const res = await fetch(`${SERVICE}/__test/${path}`, { method: "POST" });
  expect(res.ok).toBe(true);
}

/** 打开受保护页 → 到达专门登录页 /login（不自动跳转）→ 点击「使用 Keycloak 登录」→ 假 IdP 表单 → 回到首页 */
export async function login(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
  await page.getByRole("link", { name: "使用 Keycloak 登录" }).click();
  await expect(page).toHaveURL(new RegExp(`^${IDP}/`));
  await submitIdpForm(page);
  await expect(page.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();
}

export async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
