# AGENTS — control-plane/platform-admin（管理界面 + BFF）

遵循仓库根 [`AGENTS.md`](../../AGENTS.md)；本文件补充 platform-admin 的技术栈、命令与门禁。规格见 [`specs/004-tenant-manager/`](../../specs/004-tenant-manager/)，契约见其中 `contracts/tenant-manager-api.yaml`。后端见 [`../tenant-manager/AGENTS.md`](../tenant-manager/AGENTS.md)。模式复用自 [`platform/platform-web`](../../platform/platform-web/AGENTS.md)（**复制模式，不跨项目 import**）。

platform-admin 是 tenant-manager（Spring Authorization Server）的 **OIDC 机密客户端，同时是 BFF**：浏览器只持有不透明的 `HttpOnly; SameSite=Lax`（HTTPS 加 `Secure`）会话 cookie；access / refresh / id 令牌与 client secret 只存在于服务端（进程内存会话、环境变量），**从不下发浏览器，也不写日志**。账号密码在 tenant-manager 自带的登录页输入，本应用从不接触密码。与 platform-web 的差异：platform-web 把 OIDC 全部委托给 platform-service；这里没有中间服务，OIDC 客户端逻辑（`lib/oidc`、`lib/session`）就在本应用服务端。

## 技术栈与目录

- TypeScript 5、Node.js 22、Next.js 15（App Router，`src/`）、React 19、Tailwind CSS 4、shadcn/ui 风格组件（Radix，`radix-ui`）、lucide-react、zod、jose（id_token / JWKS 校验）。OIDC 用 fetch + jose 自实现（授权码 + PKCE S256、`client_secret_basic`），未引入 openid-client。
- 测试：Jest + React Testing Library（组件，jsdom）、Jest node 环境（服务端模块）、MSW（tenant-manager 桩，含 `/oauth2/*` 与少量 `/api/v1`，位于 `tests/support/msw/tenant-manager.ts`）、Playwright（E2E，用 `e2e/support/fake-tenant-manager.mjs`）。
- 目录：
  - `src/app/`：`login/`（登录页，`?error=` 提示）、`auth/{login,callback,logout}`（Route Handler）、`api/[...path]`（BFF 代理）、`(shell)/`（受保护页面：`users`、`users/[id]`、`tenants`、`tenants/[id]`、首页分流、`not-found`、`[...slug]` 兜底）
  - `src/components/`：`ui/`（shadcn 供应商代码，覆盖率排除）、`shell/`（侧栏、顶栏、用户菜单、退出确认、会话过期提示、当前用户 Provider）、`common/`（FormDialog、分页、过滤条等）、`users/`、`tenants/`、`layout/`
  - `src/lib/`：服务端模块一律 `import "server-only"`：`config`、`audit`、`oidc/`（`client`、`pkce`、`attempts`）、`session/`（`store`、`manager`、`cookie`、`current`）、`service-client/`（`index` 转发与续期、`api` 类型化读取、`types.generated.ts`）、`proxy`、`problem`、`security/`；浏览器也用的纯模块：`utils`、`api-client`、`mutate`、`permissions`、`problem-message`、`list-params`、`uuid`
  - `src/middleware.ts`：把原始路径写入 `x-pathname`，供守卫构造 `returnTo`
  - `tests/{unit,components,support}/`、`e2e/`

## 命令（在 `control-plane/platform-admin/` 下执行）

```bash
npm install          # 安装依赖
npm run dev          # 开发服务器（需先设环境变量，见下）
npm run lint         # lint
npm run typecheck    # 类型检查
npm run test         # 单元 / 组件测试
npm run test:cov     # 带覆盖率（行覆盖率 < 90% 则失败）
npm run build        # 生产构建
npm run e2e          # Playwright E2E（自动启动假 tenant-manager 与本应用；首次需 `npx playwright install chromium`）
npm run e2e:integration  # 联调：真实 tenant-manager jar + 一次性 Postgres 容器（需 Docker、Java 21、Maven；见「联调用例」）
npm run security:check  # 安全自检（需先 build）：server-only、浏览器包无机密、客户端组件不碰令牌、仓库无疑似秘密
npm run gen:api      # 由 tenant-manager 契约重新生成 src/lib/service-client/types.generated.ts
```

## 登录、会话与 API 代理

- **登录**：`/auth/login` 生成 state / nonce / PKCE verifier，存**服务端**登录尝试存储（一次性、10 分钟），浏览器只带不透明 id 的 `pa_login` cookie；302 到 `{ISSUER}/oauth2/authorize`。`/auth/callback` 校验 state（常量时间）、授权码换令牌、校验 id_token（签名/`iss`/`aud`/`nonce`）、建会话、302 到经 `return-to.ts` 校验的 `returnTo`。失败回 `/login?error=request_expired|cancelled|idp_unavailable|failed`。
- **会话**：进程内存（`globalThis` 单例），空闲 30 分钟 / 绝对 8 小时（env 可调）。access token 剩余 < 30 秒时透明续期，**同一会话并发请求单飞**；refresh token 轮换，保存新值；续期被拒（授权撤销、用户停用）→ 销毁会话 → 401；令牌端点暂不可用时：旧 token 仍有效则继续用，已过期则返回 503 且保留会话（不踢人）。API 返回 401 时强制续期并重试一次，仍 401 则销毁会话。
- **退出**：`POST /auth/logout`（同源校验 + `X-Requested-With: platform-admin`）→ 销毁会话、尽力撤销 refresh token、返回 `{ISSUER}/connect/logout?id_token_hint&client_id&post_logout_redirect_uri={BASE_URL}/`，浏览器整页跳转（回跳地址固定取自配置）。
- **API 代理**：浏览器只调同源 `/api/*`（`src/lib/proxy.ts` 白名单 + 方法校验，未列出的路径 404、方法不符 405；路径参数须为 UUID）；BFF 附 `Authorization: Bearer`，转发后**原样透传状态码与 problem+json**；非 GET 必须同源且带 `X-Requested-With: platform-admin`（否则 403 `csrf_failed`）；GET 只转发 `q/status/page/size`；请求体上限 64 KB。页面（服务端组件）直接用 `service-client/api.ts` 读数据，写操作由客户端岛经 `lib/mutate.ts` 调 `/api/*`。
- **权限**：界面按 `GET /me` 的 `permissions` 显示/隐藏入口（`can()` / `useCan()`），**仅是提示**；服务端以数据库为准，越权返回 403 并在界面显示可读提示。错误提示映射见 `lib/problem-message.ts`（后端 400/404/409 的 `detail` 已是中文业务提示，直接展示）。

## 测试与覆盖率

- 测试先行（red → green → refactor）：新行为或缺陷修复先写会失败的测试。
- **覆盖率口径：行覆盖率 ≥ 90%**，工具 Jest 内置覆盖率（`coverageThreshold`），CI 同样执行。
- **排除路径**（只允许放不含业务逻辑的代码，终审在 PR 评审）：`src/components/ui/**`（shadcn 供应商代码）、`**/*.generated.ts`（OpenAPI 生成）、`**/*.d.ts`。
- ESM-only 依赖（`jose`、`msw` 等）通过 `jest.config.mjs` 的 `transformIgnorePatterns` 白名单转换；新增 ESM-only 依赖导致 Jest 报 "Must use import to load ES Module" 时，把包名加入该白名单。jsdom 环境没有 `Response`/`TextEncoder`：用到它们的测试加 `/** @jest-environment node */`。
- `tests/unit/log-hygiene.test.ts`：完整登录/调用/退出/故障流程的控制台输出不得含令牌、授权码、state、nonce、会话 id、密码、client secret。

## 环境变量与示例配置

见 `.env.example`（仅占位值）。真实值只通过部署环境注入，禁止入库。

| 变量 | 说明 | 默认 |
|---|---|---|
| `PLATFORM_ADMIN_BASE_URL` | 本应用对外地址；回调 `{BASE}/auth/callback` 与退出回跳 `{BASE}/` 须在 tenant-manager 白名单内；`https` 时 cookie 带 `Secure` | `http://localhost:3000` |
| `TENANT_MANAGER_URL` | BFF 访问 tenant-manager 的地址（令牌端点、JWKS、`/api/v1`） | `http://localhost:8081` |
| `TENANT_MANAGER_ISSUER_URI` | 对外 issuer（授权/退出端点前缀，id_token 的 `iss`）；缺省等于 `TENANT_MANAGER_URL` | — |
| `TENANT_MANAGER_CLIENT_ID` | OIDC 客户端 id | `platform-admin` |
| `TENANT_MANAGER_CLIENT_SECRET` | OIDC 客户端 secret（**必填**，仅服务端） | — |
| `PLATFORM_ADMIN_SESSION_IDLE_SECONDS` / `..._ABSOLUTE_SECONDS` | 会话空闲 / 绝对时长 | `1800` / `28800` |

配置在首次使用时读取并校验（build 阶段不需要 secret）；缺 secret 或格式错误时抛出不含取值的错误。

## 已知限制

- 会话与登录尝试存放在**本进程内存**（单实例）：重启或多实例会导致登录失效/回调失败；换共享存储只需替换 `MemorySessionStore` / `AttemptStore`。
- 角色变更最迟在 access token（5 分钟）过期后体现在令牌 claim，但 API 以库为准，**权限变更对 API 立即生效**；界面入口按登录时 `/me` 的结果在每次页面渲染时重新取，故也基本即时。
- 授权/退出端点走 `TENANT_MANAGER_ISSUER_URI`、令牌/JWKS/API 走 `TENANT_MANAGER_URL`，路径按 Spring Authorization Server 默认（`/oauth2/*`、`/connect/logout`）硬编码，未做 discovery。
- 窄屏适配本期不做（桌面 ≥ 1280px，结构弹性，接入点同 platform-web 文档）；默认 `npm run e2e` 使用假 tenant-manager；真实后端的自动化联调见 `npm run e2e:integration`（本地手动运行，尚未接入 CI）。
- 列表页固定每页 20 条；成员选择器按关键字搜索启用用户（最多 10 条），不支持无限滚动。

## Docker

`Dockerfile`（多阶段：`npm ci` → `npm run build` → `node:22-alpine` 运行，`node` 用户，带健康检查）与 `.dockerignore`（排除 `node_modules/`、`.next/`、`.env*`、密钥文件）在本目录；镜像里没有任何秘密，运行时用 `--env-file` 或编排系统注入。

```bash
cd control-plane/platform-admin
docker build -t platform-admin .
docker run --rm -p 3000:3000 --env-file <含上表变量的本地文件> platform-admin
```

## E2E 与假件（`e2e/`）

- `npm run e2e` 通过 `playwright.config.ts` 的 `webServer` 启动：假 tenant-manager（`e2e/support/fake-tenant-manager.mjs`，端口 4010：OIDC 端点 + 完整 `/api/v1`，权限矩阵与 409/最后管理员保护与真实服务一致；种子账号 admin/operator/auditor，密码见该文件，仅测试用；`POST /__test/reset`、`/__test/revoke-all` 控制端点；access token 有效期 10 秒以覆盖续期）、`npm run build && next start -p 3100`。无需真实后端，也无需数据库。
- 用例：`login`（错误凭据、returnTo、cookie 属性、退出）、`admin-flow`（建用户赋角色 → 建租户 → 加成员 → 停用/移除、409 提示、最后管理员保护）、`permissions`（OPERATOR/AUDITOR 界面与越权 403、CSRF、白名单）、`session`（透明续期、授权撤销、用户停用）、`a11y`（axe 无 serious/critical、键盘流程）。
- 这些脚本**只用于测试**，不得在生产路径引用。

## 联调用例（`e2e-integration/`，真后端）

`npm run e2e:integration`（`playwright.integration.config.ts`）：`globalSetup`（`e2e-integration/support/stack.ts`）启动一次性 `postgres:17-alpine` 容器（端口 55434）、现场生成 RSA 密钥、必要时 `mvn package` 构建 jar（`IT_REBUILD=1` 强制重建）并以 8082 启动真实 tenant-manager，前端用 3101；结束时清理容器与进程。所有密钥与口令为本次运行临时值。用例：`login`（统一错误提示、邮箱登录、cookie 属性与无令牌、退出后需重新登录、账号锁定）、`admin-flow`（建用户/租户/成员与 409 规则、最后管理员保护）、`permissions`（OPERATOR/AUDITOR/无角色的界面与 403、CSRF）、`session`（停用用户会话立即失效且不可重新登录、重置密码后旧密码失效）。`IT_SLOW=1` 另跑 5 分钟以上的 access token 透明续期用例。
