import { expect, test } from "@playwright/test";
import { loginAsAdmin, uniq } from "./support/helpers";

test("管理员：建用户赋角色 → 建租户 → 加成员 → 互相可见 → 停用租户与移除成员（真实后端业务规则）", async ({ page }) => {
  const s = uniq();
  const bob = `bob-${s}`;
  const slug = `acme-${s}`;
  const tenantName = `Acme ${s}`;
  await loginAsAdmin(page);

  // 创建用户并赋予平台运营角色
  await page.getByRole("button", { name: "创建用户" }).click();
  await page.getByLabel("用户名", { exact: true }).fill(bob);
  await page.getByLabel("邮箱").fill(`${bob}@example.com`);
  await page.getByLabel("显示名").fill("Bob Builder");
  await page.getByLabel("初始密码").fill("bob-password-12345");
  await page.getByLabel(/平台运营/).check();
  await page.getByRole("button", { name: "创建", exact: true }).click();
  const row = page.getByRole("row", { name: new RegExp(bob) });
  await expect(row).toContainText("平台运营");

  // 用户名重复（大小写不同）→ 409
  await page.getByRole("button", { name: "创建用户" }).click();
  await page.getByLabel("用户名", { exact: true }).fill(bob.toUpperCase());
  await page.getByLabel("邮箱").fill(`other-${s}@example.com`);
  await page.getByLabel("显示名").fill("Bob Two");
  await page.getByLabel("初始密码").fill("bob-password-12345");
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("用户名已被使用");
  await page.getByRole("button", { name: "取消" }).click();

  // 编辑角色
  await page.getByRole("button", { name: `角色 ${bob}` }).click();
  await page.getByLabel(/平台审计/).check();
  await page.getByRole("button", { name: "保存" }).click();
  await expect(row).toContainText("平台审计");

  // 创建租户
  await page.getByRole("link", { name: "租户" }).click();
  await page.getByRole("button", { name: "创建租户" }).click();
  await page.getByLabel("Slug").fill(slug);
  await page.getByLabel("租户名称").fill(tenantName);
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(page.getByRole("row", { name: new RegExp(slug) })).toContainText("启用");

  // 添加成员
  await page.getByRole("link", { name: tenantName }).click();
  await page.getByRole("button", { name: "添加成员" }).click();
  await page.getByLabel("搜索用户").fill(bob);
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await page.getByRole("radio", { name: new RegExp(`^${bob}`) }).check();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByRole("row", { name: new RegExp(bob) })).toBeVisible();

  // 重复添加 → 409
  await page.getByRole("button", { name: "添加成员" }).click();
  await page.getByLabel("搜索用户").fill(bob);
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await page.getByRole("radio", { name: new RegExp(`^${bob}`) }).check();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("该用户已是此租户成员");
  await page.getByRole("button", { name: "取消" }).click();

  // 用户详情显示所属租户
  await page.getByRole("link", { name: bob }).click();
  await expect(page.getByRole("heading", { name: "所属租户" })).toBeVisible();
  await expect(page.getByRole("link", { name: tenantName })).toBeVisible();

  // 停用租户后不可再加成员
  await page.getByRole("link", { name: tenantName }).click();
  await page.getByRole("button", { name: `停用 ${slug}` }).click();
  await page.getByRole("button", { name: "确认停用" }).click();
  await expect(page.getByText("已停用")).toBeVisible();
  await page.getByRole("button", { name: "添加成员" }).click();
  await page.getByLabel("搜索用户").fill("it-admin");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await page.getByRole("radio", { name: /^it-admin/ }).check();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("租户已停用，不能添加成员");
  await page.getByRole("button", { name: "取消" }).click();

  // 移除成员
  await page.getByRole("button", { name: `移除 ${bob}` }).click();
  await page.getByRole("button", { name: "确认移除" }).click();
  await expect(page.getByText("该租户还没有成员")).toBeVisible();
});

test("最后一个平台管理员不可停用 / 移除角色（409 提示）", async ({ page }) => {
  await loginAsAdmin(page);
  await page.getByRole("button", { name: "停用 it-admin" }).click();
  await page.getByRole("button", { name: "确认停用" }).click();
  await expect(page.getByRole("alert")).toContainText("至少需要保留一个启用的 PLATFORM_ADMIN");
  await page.getByRole("button", { name: "取消" }).click();

  await page.getByRole("button", { name: "角色 it-admin" }).click();
  await page.getByLabel(/平台管理员/).uncheck();
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("alert")).toContainText("至少需要保留一个启用的 PLATFORM_ADMIN");
});
