# AGENTS — platform/platform-web（Platform Web：界面 + BFF）

遵循仓库根 [`AGENTS.md`](../../AGENTS.md)；本文件补充 platform-web 的技术栈、命令与门禁。规格见 [`specs/002-platform-oidc-login/`](../../specs/002-platform-oidc-login/)，契约见其中 `contracts/platform-web-bff.yaml`（浏览器 ↔ web）与 `contracts/platform-service-api.yaml`（web ↔ service）。

platform-web 是 **BFF**，**不持有任何 OIDC 配置或 secret**：登录地址（授权 URL）、授权码换令牌、令牌续期、退出地址都向 platform-service 的 `/api/v1/oidc/*` 要（client secret、issuer、state/nonce/PKCE 只在 service，web 只透传其加密的 `attempt`）；令牌（access/refresh/id）只存在 platform-service 的会话里，**web 从不接触令牌**：登录成功后 service 只返回不透明会话 id，web 把它放进 `HttpOnly; SameSite=Lax`（HTTPS 下加 `Secure`）的会话 cookie，之后用 `Authorization: Session <id>` 调用 service；会话的空闲/绝对期与令牌续期都由 service 执行（spec FR-025/026，research R11）。

## 技术栈与目录

- TypeScript 5、Node.js 22、Next.js 15（App Router，`src/`）、React 19、Tailwind CSS 4、shadcn/ui 风格组件（Radix，`radix-ui`）、lucide-react、zod。
- 测试：Jest + React Testing Library（组件，jsdom）、Jest node 环境（服务端模块）、MSW（platform-service 桩，含 `/api/v1/oidc/*`，位于 `tests/support/msw/`）、Playwright（E2E，使用 `e2e/` 下的假 IdP 与假 service）。
- 目录：
  - `src/app/`：`(shell)/`（受保护页面：首页、`not-found`、`[...slug]` 兜底）、`login/`（专门登录页：登录方式列表、`?error=` 提示；已登录访问则重定向到 `returnTo`）、`auth/login`、`auth/callback`（Route Handler）、`api/me`
  - `src/components/`：`ui/`（shadcn 供应商代码，覆盖率排除）、`shell/`（侧边栏、顶栏、当前用户 Provider）、`home/`
  - `src/lib/`：服务端模块一律 `import "server-only"`：`config`、`audit/`、`oidc/`（LoginAttempt cookie、退出）、`session/`（会话 cookie、向 service 校验会话 `resolve.ts`）、`service-client/`、`security/`、`problem`；`utils.ts` 为浏览器端也用的纯函数
  - `src/middleware.ts`：把原始路径写入 `x-pathname`，供守卫构造 `returnTo`
  - `src/styles/tokens.css`：设计令牌；布局弹性（flex/grid、`min-width: 0`），不写死整页宽度
  - `tests/{unit,support}/`、`e2e/`（Playwright 用例与假 IdP / 假 service）；`src/components/layout/`（Shell、ContentArea、CardGrid、TableContainer 布局原语）

## 命令（在 `platform/platform-web/` 下执行）

```bash
npm install          # 安装依赖
npm run dev          # 开发服务器
npm run lint         # lint
npm run typecheck    # 类型检查
npm run test         # 单元 / 组件测试
npm run test:cov     # 带覆盖率（行覆盖率 < 90% 则失败）
npm run build        # 生产构建
npm run e2e          # Playwright E2E（自动启动假 IdP、假 service 与本应用，见「E2E 与假件」）
npm run security:check  # 安全自检（需先 build）：server-only、浏览器包无机密、仓库无疑似秘密
npm run gen:api      # 由 platform-service 契约重新生成 src/lib/service-client/types.generated.ts
```

## 测试与覆盖率

- 测试先行（red → green → refactor）：新行为或缺陷修复先写会失败的测试。
- **覆盖率口径：行覆盖率 ≥ 90%**，工具 Jest 内置覆盖率（`coverageThreshold`），CI 同样执行。
- **排除路径**（只允许放不含业务逻辑的代码，终审在 PR 评审）：`src/components/ui/**`（shadcn 供应商代码）、`**/*.generated.ts`（OpenAPI 生成）、`**/*.d.ts`。
- ESM-only 依赖（`jose`、`msw` 等）通过 `jest.config.mjs` 的 `transformIgnorePatterns` 白名单转换；新增 ESM-only 依赖导致 Jest 报 "Must use import to load ES Module" 时，把包名加入该白名单。

## 环境变量与示例配置

见 `.env.example`（仅占位值）。真实值只通过部署环境注入，禁止入库。**web 没有 OIDC 相关环境变量**（`PLATFORM_OIDC_*` 只配置在 platform-service，见其 `AGENTS.md`）；`scripts/security-check.sh` 会检查 web 源码与依赖没有重新引入它们。

| 变量 | 说明 | 默认 |
|---|---|---|
| `PLATFORM_BASE_URL` | 本应用对外地址；用于回调地址与重定向；`https` 时 cookie 带 `Secure` | `http://localhost:3000` |
| `PLATFORM_SERVICE_URL` | platform-service 内网地址 | `http://localhost:8080` |

## 已知限制

- 会话存放在 **platform-service 的进程内存**（单实例）；service 重启后所有人需重新登录（research R11）。web 无状态，可水平扩展；换共享存储只需改 service 的 `SessionStore`。会话 cookie 是浏览器会话 cookie（不设 maxAge），过期由 service 回 401 体现。
- 登录流程：未登录访问受保护页面 → 重定向到专门登录页 `/login?returnTo=<原路径>`（`returnTo` 经 `return-to.ts` 校验，非法回落 `/`），用户点击「使用 Keycloak 登录」（`/auth/login?returnTo=…`）后才跳转 Keycloak；退出后 Keycloak 回跳 `{PLATFORM_BASE_URL}/`（固定配置），未登录再被重定向到 `/login?returnTo=%2F`；登录过期提示框的「重新登录」也指向 `/login?returnTo=<当前路径>`。`/auth/login` 路由本身不变。
- 窄屏适配（手机、平板）本期不做，见下方「后期窄屏适配指南」；对真实 Keycloak 的自动化端到端用例（T032/T049/T058）待补，目前 e2e 使用假 IdP。
- 会话强制由 service 完成（空闲/绝对期、令牌续期）：web 在每次受保护页面/`/api/me` 请求时调 `GET /api/v1/me`，200 → 渲染，401（会话不存在/过期/续期被拒/已销毁）→ 清 cookie、记 `session_expired`、引导登录，502/网络错误 → 保留会话、`/api/me` 返回 503。
- **权限范围**：任何能在所配 realm（`s2u2m`）登录的用户都可进入，应用内没有角色检查；后续建议启用角色检查（spec Assumptions）。
- **`azp` 校验的受众范围**：platform-service 只校验令牌 `azp` = `s2u2m-platform`，而非 `aud`；将来有多个客户端调用 service 时应改用 audience mapper（research R7）。
- **E2E 用假 IdP**：真实 Keycloak 容器版本（tasks T020）延后；假 IdP 无法覆盖真实 Keycloak 的页面与 realm 配置差异。
- Keycloak 端会话结束或用户被禁用后，Platform 最迟在访问令牌有效期内（Keycloak 默认 1 分钟，可调）发现；期间已渲染的页面仍可见。Keycloak 暂不可达导致 service 无法续期时不踢人，`/api/me` 返回 503，恢复后自动正常。
- 退出时若 service 不可用：仍清除浏览器 cookie 并回 `/login`，但 service 里的会话要等其空闲/绝对期才结束；重新登录总是新会话 id，旧会话不会被复用。登录成功时 web 不会主动销毁旧会话 cookie 对应的 service 会话（同样等其过期）。
- 审计日志的 `logout` 事件不含 `sub`（web 不再持有会话内容）。
- 未登录访问受保护页面由服务端 `redirect()` 返回 `307`（Next 对 GET 的临时重定向），语义与契约中的 302 等价。
- Keycloak 侧会话结束的发现延迟、任何 realm 用户可进入与 `azp` 校验范围的风险见 spec/research（R5、R7）。

## Docker

本应用以容器运行。`Dockerfile`（多阶段：`npm ci` → `npm run build` → `node:22-alpine` 运行，`node` 用户，带健康检查）与 `.dockerignore`（排除 `node_modules/`、`.next/`、`.env*`、密钥文件）在本目录；`.env.local` 不会进入构建上下文，镜像里没有任何秘密（web 本身也不持有 client secret）。

```bash
cd platform/platform-web
docker build -t platform-web .
docker run --rm -p 3000:3000 --env-file <含下列变量的本地文件> platform-web
```

- 运行时需注入：`PLATFORM_BASE_URL`、`PLATFORM_SERVICE_URL`（容器内要指向 platform-service 的内网地址，不能是 `localhost`）。OIDC 的 issuer、client-id、client secret、回跳白名单与会话时长（`PLATFORM_SESSION_IDLE/ABSOLUTE`）都在 platform-service 配置，其白名单须包含 `{PLATFORM_BASE_URL}/auth/callback` 与 `{PLATFORM_BASE_URL}/`。
- web 容器无状态（会话在 platform-service 内存里；**platform-service 只能运行一个实例**，其重启后所有人需重新登录）。
- 运行阶段带完整 `node_modules`（`next.config.ts` 运行需要），镜像较大；后续若改用 `output: "standalone"`，需同时调整 e2e 对 `next start` 的使用。

## E2E 与假件（`e2e/`）

- `npm run e2e` 会通过 `playwright.config.ts` 的 `webServer` 启动：假 IdP（`e2e/support/fake-idp.mjs`，端口 4010）、假 platform-service（`e2e/support/fake-service.mjs`，端口 4020，实现 `/api/v1/me` 与 `/api/v1/oidc/{login,session,logout}`：令牌与会话存在它的内存里、空闲/绝对期与续期都在它里面，client secret 测试值 `e2e-client-secret` 只交给它；测试控制端点 `POST /__test/expire-idle` 把所有会话的"上次活动"推到很早以前）、`npm run build && next start -p 3100`（web 进程没有任何 OIDC 配置）。**无需真实 Keycloak，也不下载浏览器**（使用本机 Playwright 缓存里的 chromium）。
- 假 IdP 用 jose 生成 RS256 密钥，行为：
  - discovery、jwks；
  - authorize：无 IdP 会话 cookie 时返回**登录表单**（固定测试账号 `alice` / `alice-pw`，仅测试用；其他账号或错误密码停留在表单并显示"用户名或密码错误"），成功后写 IdP 会话 cookie 并 302 回 `redirect_uri`（带 `code` 与原 `state`）；已有 IdP 会话则自动放行（模拟 SSO）；
  - token：校验 client 认证与 PKCE S256；访问令牌有效期由 `FAKE_IDP_ACCESS_TOKEN_TTL` 控制（e2e 设为 10 秒）；refresh_token 轮换，IdP 会话结束后返回 `invalid_grant`；
  - end_session：清除 IdP 会话，只回跳固定的 `FAKE_IDP_POST_LOGOUT_URI`；
  - **测试控制端点（POST）**：`/__test/reset`（清空会话与不可用开关）、`/__test/end-sessions`（结束所有 IdP 会话，模拟 Keycloak 管理端结束会话）、`/__test/unavailable?on=1|0`（token/refresh 端点断开连接，模拟 IdP 不可达）。
  - 固定用户 Alice Admin。假 service 用假 IdP 的 JWKS 校验 Bearer（签名、`iss`、`azp`），`GET /api/v1/me` 返回固定用户。
- 这两个脚本**只用于测试**，不得在生产路径引用。后续 T032/T049/T058 可复用；需要"再次登录必须输入凭据"或"Keycloak 端结束会话"的场景时，在假 IdP 上扩展（例如增加登录表单与会话开关）。
- 用例：`e2e/login.spec.ts`（错误凭据、登录、刷新/新标签页免登录）、`e2e/logout.spec.ts`（退出落在 `/login`、后退与直接访问被拦、再次登录需凭据）、`e2e/expiry.spec.ts`（空闲期已过、IdP 端结束会话、IdP 不可达时 503 与恢复）、`e2e/layout.spec.ts`（1280/1440/1920 三种宽度，无横向滚动）、`e2e/a11y.spec.ts`（axe 无 serious/critical、键盘流程）。公共步骤见 `e2e/support/helpers.ts`。

## 后期窄屏适配指南

当前只做桌面形态（≥ 1280px 验证）。结构已按弹性搭好（由 `tests/unit/layout-structure.test.tsx` 守护），后期只加窄屏样式与交互，不改数据流。设计稿窄屏形态（< 900px，手机按 390px 设计）与接入点：

| 设计稿窄屏形态 | 接入点 |
|---|---|
| 侧栏变抽屉（默认收起，覆盖在内容之上） | `src/components/layout/shell.tsx`：加抽屉状态与遮罩；`src/components/shell/sidebar.tsx`：窄屏下改为抽屉内容（桌面保持固定 `--sidebar-width`） |
| 顶栏出现汉堡按钮（aria-label、控制抽屉） | `src/components/shell/topbar.tsx`（左侧新增按钮；搜索框可折叠为图标） |
| 卡片、图表单列 | `src/components/layout/card-grid.tsx` 已是 `auto-fit/minmax(220px,1fr)`，窄屏自然单列；首页图表与快捷操作的网格在 `src/components/home/home.tsx`（`minmax(320px,1fr)`，窄屏需调小） |
| 表格横向滚动 | `src/components/layout/table-container.tsx` 已提供 `overflow-x-auto` |
| 内容区边距收紧 | `src/components/layout/shell.tsx` 的 `<main>` 内边距、`src/components/layout/content-area.tsx` |
| 登录入口页单列（品牌区在上或隐藏） | `src/app/login/login-view.tsx`（目前左右各占一半） |

窄屏样式用 Tailwind 断点（如 `max-[900px]:`）叠加，避免改动桌面类名；新增窄屏用例放到 Playwright（390px 视口）。
