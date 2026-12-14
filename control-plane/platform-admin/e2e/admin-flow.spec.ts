import { expect, test } from "@playwright/test";
import { loginAs, tmControl } from "./support/helpers";

test.beforeEach(() => tmControl("reset"));

test("引导管理员：建用户并赋角色 → 建租户 → 加成员 → 互相可见 → 停用与移除", async ({ page }) => {
  await loginAs(page, "admin", /\/users$/);

  // 创建用户并赋予平台运营角色
  await page.getByRole("button", { name: "创建用户" }).click();
  await page.getByLabel("用户名", { exact: true }).fill("bob");
  await page.getByLabel("邮箱").fill("bob@example.com");
  await page.getByLabel("显示名").fill("Bob Builder");
  await page.getByLabel("初始密码").fill("bob-password-12345");
  await page.getByLabel(/平台运营/).check();
  await page.getByRole("button", { name: "创建", exact: true }).click();
  const row = page.getByRole("row", { name: /bob/ });
  await expect(row).toContainText("平台运营");

  // 重名 → 409 提示
  await page.getByRole("button", { name: "创建用户" }).click();
  await page.getByLabel("用户名", { exact: true }).fill("bob");
  await page.getByLabel("邮箱").fill("bob2@example.com");
  await page.getByLabel("显示名").fill("Bob Two");
  await page.getByLabel("初始密码").fill("bob-password-12345");
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("用户名已被使用");
  await page.getByRole("button", { name: "取消" }).click();

  // 编辑角色
  await page.getByRole("button", { name: "角色 bob" }).click();
  await page.getByLabel(/平台审计/).check();
  await page.getByRole("button", { name: "保存" }).click();
  await expect(row).toContainText("平台审计");

  // 创建租户
  await page.getByRole("link", { name: "租户" }).click();
  await page.getByRole("button", { name: "创建租户" }).click();
  await page.getByLabel("Slug").fill("acme");
  await page.getByLabel("租户名称").fill("Acme Corp");
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(page.getByRole("row", { name: /acme/ })).toContainText("启用");

  // 添加成员
  await page.getByRole("link", { name: "Acme Corp" }).click();
  await page.getByRole("button", { name: "添加成员" }).click();
  await page.getByLabel("搜索用户").fill("bob");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await page.getByRole("radio", { name: /^bob/ }).check();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByRole("row", { name: /bob/ })).toBeVisible();

  // 重复添加 → 409
  await page.getByRole("button", { name: "添加成员" }).click();
  await page.getByLabel("搜索用户").fill("bob");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await page.getByRole("radio", { name: /^bob/ }).check();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("该用户已是此租户成员");
  await page.getByRole("button", { name: "取消" }).click();

  // 用户详情显示所属租户
  await page.getByRole("link", { name: "bob" }).click();
  await expect(page.getByRole("heading", { name: "所属租户" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Acme Corp" })).toBeVisible();

  // 停用租户后不可再加成员（409 提示）；停用/启用状态可见
  await page.getByRole("link", { name: "Acme Corp" }).click();
  await page.getByRole("button", { name: "停用 acme" }).click();
  await page.getByRole("button", { name: "确认停用" }).click();
  await expect(page.getByText("已停用")).toBeVisible();
  await page.getByRole("button", { name: "添加成员" }).click();
  await page.getByLabel("搜索用户").fill("operator");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await page.getByRole("radio", { name: /^operator/ }).check();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("租户已停用，不能添加成员");
  await page.getByRole("button", { name: "取消" }).click();

  // 移除成员
  await page.getByRole("button", { name: "移除 bob" }).click();
  await page.getByRole("button", { name: "确认移除" }).click();
  await expect(page.getByText("该租户还没有成员")).toBeVisible();
});

test("最后一个平台管理员不可停用/移除角色（409 提示）；搜索与分页参数保留", async ({ page }) => {
  await loginAs(page, "admin", /\/users$/);
  await page.getByRole("button", { name: "停用 admin" }).click();
  await page.getByRole("button", { name: "确认停用" }).click();
  await expect(page.getByRole("alert")).toHaveText("不能停用最后一个平台管理员");
  await page.getByRole("button", { name: "取消" }).click();

  await page.getByRole("button", { name: "角色 admin" }).click();
  await page.getByLabel(/平台管理员/).uncheck();
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("alert")).toHaveText("不能移除最后一个平台管理员");
  await page.getByRole("button", { name: "取消" }).click();

  await page.getByLabel("关键字").fill("oper");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await expect(page).toHaveURL(/q=oper/);
  await expect(page.getByRole("row", { name: /operator/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /auditor/ })).toHaveCount(0);
});
