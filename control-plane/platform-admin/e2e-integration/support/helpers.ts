import { expect, type Browser, type Page } from "@playwright/test";
import { IT } from "../../playwright.integration.config";

export const ADMIN = { username: IT.adminUsername, password: IT.adminPassword };
export const CSRF = { "x-requested-with": "platform-admin", origin: IT.web };

/** 每次运行内唯一的后缀，避免用例之间（同一个真实数据库）互相冲突 */
export const uniq = () => Math.random().toString(36).slice(2, 8);

export async function submitLoginForm(page: Page, login: string, password: string) {
  await page.getByLabel("用户名或邮箱").fill(login);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
}

/** 受保护页 → 专门登录页 → 点「登录」→ 真实 tenant-manager 登录表单 → 回到分流后的页面 */
export async function loginAs(page: Page, login: string, password: string, landing: RegExp = /\/(users|tenants)$/) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`^${IT.tm}/login`));
  await submitLoginForm(page, login, password);
  await expect(page).toHaveURL(landing);
}

export async function loginAsAdmin(page: Page) {
  await loginAs(page, ADMIN.username, ADMIN.password, /\/users$/);
}

/** 在已登录管理员的页面上经 BFF 创建用户，返回 id */
export async function createUser(
  admin: Page,
  u: { username: string; password: string; roles?: string[] },
): Promise<string> {
  const res = await admin.request.post("/api/users", {
    headers: CSRF,
    data: {
      username: u.username,
      email: `${u.username}@example.com`,
      displayName: u.username,
      password: u.password,
      platformRoles: u.roles ?? [],
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).id;
}

/** 新开一个独立浏览器上下文（独立 cookie），并以指定账号登录 */
export async function newSession(browser: Browser, login: string, password: string, landing?: RegExp) {
  const context = await browser.newContext({ baseURL: IT.web });
  const page = await context.newPage();
  await loginAs(page, login, password, landing);
  return { context, page };
}
