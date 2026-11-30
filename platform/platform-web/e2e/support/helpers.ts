import { expect, type Page } from "@playwright/test";

export const WIDTHS = [1280, 1440, 1920] as const;

/** 通过假 IdP 完成登录，落在首页 */
export async function login(page: Page) {
  await page.goto("/login");
  await page.getByRole("link", { name: "使用 Keycloak 登录" }).click();
  await expect(page.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();
}

export async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
