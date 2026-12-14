import { expect, test } from "@playwright/test";
import { ADMIN, CSRF, createUser, newSession, uniq } from "./support/helpers";

const PASSWORD = "role-user-password-1";

test("OPERATOR 管租户与成员、用户只读；AUDITOR 全只读；越权写接口被真实后端 403；无角色用户不能读任何业务数据", async ({
  browser,
}) => {
  const s = uniq();
  const admin = await newSession(browser, ADMIN.username, ADMIN.password, /\/users$/);
  const operator = `op-${s}`;
  const auditor = `au-${s}`;
  const nobody = `no-${s}`;
  await createUser(admin.page, { username: operator, password: PASSWORD, roles: ["PLATFORM_OPERATOR"] });
  await createUser(admin.page, { username: auditor, password: PASSWORD, roles: ["PLATFORM_AUDITOR"] });
  await createUser(admin.page, { username: nobody, password: PASSWORD });
  await admin.context.close();

  // OPERATOR
  const op = await newSession(browser, operator, PASSWORD);
  await op.page.goto("/users");
  await expect(op.page.getByRole("button", { name: "创建用户" })).toHaveCount(0);
  await expect(op.page.getByRole("button", { name: /^(编辑|角色|停用|重置密码) / })).toHaveCount(0);
  await op.page.getByRole("link", { name: "租户" }).click();
  await op.page.getByRole("button", { name: "创建租户" }).click();
  await op.page.getByLabel("Slug").fill(`ops-${s}`);
  await op.page.getByLabel("租户名称").fill(`Ops ${s}`);
  await op.page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(op.page.getByRole("row", { name: new RegExp(`ops-${s}`) })).toBeVisible();
  const evil = await op.page.request.post("/api/users", {
    headers: CSRF,
    data: { username: `evil-${s}`, email: `evil-${s}@x.io`, displayName: "E", password: "long-enough-pass" },
  });
  expect(evil.status()).toBe(403);
  await op.context.close();

  // AUDITOR
  const au = await newSession(browser, auditor, PASSWORD);
  await au.page.goto("/users");
  await expect(au.page.getByRole("button", { name: /创建|编辑|停用|角色|重置/ })).toHaveCount(0);
  await au.page.getByRole("link", { name: "租户" }).click();
  await expect(au.page.getByRole("button", { name: /创建租户|编辑|停用/ })).toHaveCount(0);
  const create = await au.page.request.post("/api/tenants", { headers: CSRF, data: { slug: `no-${s}`, name: "Nope" } });
  expect(create.status()).toBe(403);
  expect((await au.page.request.get("/api/users")).status()).toBe(200);
  await au.context.close();

  // 无角色：可登录，但业务数据一律 403
  const none = await newSession(browser, nobody, PASSWORD, /.*/);
  expect((await none.page.request.get("/api/users")).status()).toBe(403);
  expect((await none.page.request.get("/api/tenants")).status()).toBe(403);
  await none.context.close();
});

test("缺少自定义头的写请求被 BFF 拒绝；未登录访问 /api/* 为 401", async ({ browser, request }) => {
  expect((await request.get("/api/users")).status()).toBe(401);
  const admin = await newSession(browser, ADMIN.username, ADMIN.password, /\/users$/);
  const res = await admin.page.request.post("/api/tenants", { data: { slug: `x-${uniq()}`, name: "X" } });
  expect(res.status()).toBe(403);
  expect((await res.json()).code).toBe("csrf_failed");
  await admin.context.close();
});
