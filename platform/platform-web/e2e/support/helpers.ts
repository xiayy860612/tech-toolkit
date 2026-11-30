import { expect, type Page } from "@playwright/test";

export const WIDTHS = [1280, 1440, 1920] as const;

/** 打开受保护页 → 到达专门登录页 /login（不自动跳转）→ 点击「使用 Keycloak 登录」→ 经假 IdP 回到首页 */
export async function login(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
  await page.getByRole("link", { name: "使用 Keycloak 登录" }).click();
  await expect(page.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();
}

export async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
