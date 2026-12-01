import { expect, test } from "@playwright/test";
import { idpControl, login, serviceControl } from "./support/helpers";

// 假 IdP 的访问令牌有效期在 playwright.config.ts 里设为 10 秒
const TOKEN_TTL_MS = 10_000;

test.beforeEach(() => idpControl("reset"));

test("IdP 端结束会话，访问令牌过期后刷新 → 被引导到 /login 并带原页面 returnTo（US3-1、SC-011）", async ({ page }) => {
  await login(page);
  await idpControl("end-sessions");
  await page.waitForTimeout(TOKEN_TTL_MS + 1_000);

  await page.goto("/audit");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Faudit$/);
  await expect(page.getByRole("heading", { name: "登录管理后台" })).toBeVisible();
});

test("空闲期已过（service 判会话失效）→ 刷新被引导到 /login 并带 returnTo；/api/me 返回 401 并清除会话 cookie（FR-026）", async ({ page }) => {
  await login(page);
  await serviceControl("expire-idle");

  const me = await page.request.get("/api/me");
  expect(me.status()).toBe(401);
  expect((await me.json()).code).toBe("session_expired");

  await page.goto("/audit");
  await expect(page).toHaveURL(/\/login\?returnTo=%2Faudit$/);
});

test("令牌过期后 IdP 不可用：会话保留、/api/me 返回 503；恢复后下一次请求恢复 200（SC-011）", async ({ page }) => {
  await login(page);
  await page.waitForTimeout(TOKEN_TTL_MS + 1_000);

  await idpControl("unavailable?on=1");
  const down = await page.request.get("/api/me");
  expect(down.status()).toBe(503);
  expect((await down.json()).code).toBe("service_unavailable");

  // 页面仍可进入（会话没被踢），并提示可重试
  await page.reload();
  await expect(page).toHaveURL("http://localhost:3100/");
  await expect(page.getByText("服务暂不可用，请稍后重试")).toBeVisible();

  await idpControl("unavailable?on=0");
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.getByRole("heading", { name: /欢迎回来，Alice Admin/ })).toBeVisible();
  expect((await page.request.get("/api/me")).status()).toBe(200);
});
