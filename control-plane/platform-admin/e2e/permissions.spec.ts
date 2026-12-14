import { expect, test } from "@playwright/test";
import { loginAs, tmControl } from "./support/helpers";

test.beforeEach(() => tmControl("reset"));

const csrf = { "x-requested-with": "platform-admin", origin: "http://localhost:3100" };

test("OPERATOR：可管理租户与成员；用户页只读（无创建/行操作）；越权接口被服务端 403", async ({ page }) => {
  await loginAs(page, "operator", /\/users$/);
  await expect(page.getByRole("button", { name: "创建用户" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(编辑|角色|停用|重置密码) / })).toHaveCount(0);

  await page.getByRole("link", { name: "租户" }).click();
  await page.getByRole("button", { name: "创建租户" }).click();
  await page.getByLabel("Slug").fill("ops-co");
  await page.getByLabel("租户名称").fill("Ops Co");
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(page.getByRole("row", { name: /ops-co/ })).toBeVisible();

  // 界面隐藏了用户写入口，但服务端才是真正的防线：直接调接口也是 403（问题详情原样透传）
  const res = await page.request.post("/api/users", {
    headers: csrf,
    data: { username: "evil", email: "e@x.io", displayName: "E", password: "long-enough-pass" },
  });
  expect(res.status()).toBe(403);
  expect((await res.json()).status).toBe(403);
});

test("AUDITOR：全界面只读；写接口全部 403", async ({ page }) => {
  await loginAs(page, "auditor", /\/users$/);
  await expect(page.getByRole("link", { name: "用户" })).toBeVisible();
  await expect(page.getByRole("button", { name: /创建|编辑|停用|角色|重置/ })).toHaveCount(0);

  await page.getByRole("link", { name: "租户" }).click();
  await expect(page.getByRole("button", { name: /创建租户|编辑|停用/ })).toHaveCount(0);

  const create = await page.request.post("/api/tenants", { headers: csrf, data: { slug: "nope-co", name: "Nope" } });
  expect(create.status()).toBe(403);
  const list = await page.request.get("/api/users");
  expect(list.status()).toBe(200);
});

test("缺少同源/自定义头的写请求被 BFF 拒绝（403 csrf_failed）", async ({ page }) => {
  await loginAs(page, "admin");
  const res = await page.request.post("/api/tenants", { data: { slug: "x-co", name: "X" } });
  expect(res.status()).toBe(403);
  expect((await res.json()).code).toBe("csrf_failed");
});

test("未登录访问 /api/* 返回 401；不在白名单的路径 404", async ({ request, page }) => {
  expect((await request.get("/api/users")).status()).toBe(401);
  await loginAs(page, "admin");
  expect((await page.request.get("/api/admin/secret")).status()).toBe(404);
});
