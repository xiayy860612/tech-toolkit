import { expect, test } from "@playwright/test";
import { ADMIN, CSRF, createUser, newSession, submitLoginForm, uniq } from "./support/helpers";

const PASSWORD = "session-user-password-1";

test("用户被停用后，其会话立即失效（授权被撤销，刷新后回到登录页）；停用账号不能重新登录", async ({ browser }) => {
  const s = uniq();
  const admin = await newSession(browser, ADMIN.username, ADMIN.password, /\/users$/);
  const name = `ses-${s}`;
  const id = await createUser(admin.page, { username: name, password: PASSWORD, roles: ["PLATFORM_AUDITOR"] });

  const victim = await newSession(browser, name, PASSWORD);
  await victim.page.goto("/users");
  await expect(victim.page.getByRole("heading", { name: "用户", exact: true })).toBeVisible();

  const res = await admin.page.request.put(`/api/users/${id}/status`, { headers: CSRF, data: { status: "DISABLED" } });
  expect(res.status()).toBe(200);

  await victim.page.goto("/users");
  await expect(victim.page).toHaveURL(/\/login\?returnTo=%2Fusers$/);

  await victim.page.getByRole("link", { name: "登录", exact: true }).click();
  await victim.page.getByLabel("用户名或邮箱").fill(name);
  await victim.page.getByLabel("密码").fill(PASSWORD);
  await victim.page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(victim.page).toHaveURL(/localhost:8082\/login/);
  await victim.context.close();
  await admin.context.close();
});

test("重置密码后：旧密码不能再登录，新密码可以", async ({ browser, page }) => {
  const s = uniq();
  const admin = await newSession(browser, ADMIN.username, ADMIN.password, /\/users$/);
  const name = `rst-${s}`;
  const id = await createUser(admin.page, { username: name, password: PASSWORD, roles: ["PLATFORM_AUDITOR"] });

  const res = await admin.page.request.put(`/api/users/${id}/password`, {
    headers: CSRF,
    data: { password: "brand-new-password-2" },
  });
  expect(res.status()).toBe(204);
  await admin.context.close();

  await page.goto("/");
  await page.getByRole("link", { name: "登录", exact: true }).click();
  await submitLoginForm(page, name, PASSWORD);
  await expect(page).toHaveURL(/localhost:8082\/login/); // 旧密码被拒
  await submitLoginForm(page, name, "brand-new-password-2");
  await expect(page).toHaveURL(/\/users$/);
});

// access token 为 5 分钟，覆盖透明续期需要等待超过有效期；默认跳过，IT_SLOW=1 时运行。
test("access token 过期后透明续期：会话不中断", async ({ browser }) => {
  test.skip(process.env.IT_SLOW !== "1", "设置 IT_SLOW=1 运行（需等待 5 分钟以上）");
  test.setTimeout(8 * 60_000);
  const admin = await newSession(browser, ADMIN.username, ADMIN.password, /\/users$/);
  await admin.page.waitForTimeout(5 * 60_000 + 10_000);
  await admin.page.reload();
  await expect(admin.page.getByRole("heading", { name: "用户", exact: true })).toBeVisible();
  await admin.context.close();
});
