import { expect, type Page } from "@playwright/test";

export const TM = "http://localhost:4010";

/** 假 tenant-manager 里的种子账号（仅测试用） */
export const ACCOUNTS = {
  admin: { username: "admin", password: "admin-password-1", display: "Admin User" },
  operator: { username: "operator", password: "operator-password-1", display: "Operator User" },
  auditor: { username: "auditor", password: "auditor-password-1", display: "Auditor User" },
} as const;

/** 假 tenant-manager 的测试控制端点（reset / revoke-all） */
export async function tmControl(path: string) {
  const res = await fetch(`${TM}/__test/${path}`, { method: "POST" });
  expect(res.ok).toBe(true);
}

export async function submitLoginForm(page: Page, username: string, password: string) {
  await page.getByLabel("用户名或邮箱").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
}

/** 打开受保护页 → 到达专门登录页 → 点击「登录」→ tenant-manager 登录表单 → 回到首页分流后的页面 */
export async function loginAs(page: Page, who: keyof typeof ACCOUNTS, landing: RegExp = /\/(users|tenants)$/) {
  const a = ACCOUNTS[who];
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/);
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`^${TM}/`));
  await submitLoginForm(page, a.username, a.password);
  await expect(page).toHaveURL(landing);
  await expect(page.getByRole("button", { name: new RegExp(a.display) })).toBeVisible();
}
