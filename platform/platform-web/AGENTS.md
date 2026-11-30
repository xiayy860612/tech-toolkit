# AGENTS — platform/platform-web（Platform Web：界面 + BFF）

遵循仓库根 [`AGENTS.md`](../../AGENTS.md)；本文件补充 platform-web 的技术栈、命令与门禁。规格见 [`specs/002-platform-oidc-login/`](../../specs/002-platform-oidc-login/)，契约见其中 `contracts/platform-web-bff.yaml`（浏览器 ↔ web）与 `contracts/platform-service-api.yaml`（web ↔ service）。

platform-web 是 **BFF**：服务端部分作为 OIDC 机密客户端（`openid-client`，授权码 + PKCE S256，`state` + `nonce`）对接 Keycloak；令牌只存在服务端会话里，浏览器只持有 `HttpOnly; SameSite=Lax`（HTTPS 下加 `Secure`）的不透明会话 cookie；服务端带用户访问令牌调用 platform-service。

## 技术栈与目录

- TypeScript 5、Node.js 22、Next.js 15（App Router，`src/`）、React 19、Tailwind CSS 4、shadcn/ui 风格组件（Radix，`radix-ui`）、lucide-react、`openid-client`、zod。
- 测试：Jest + React Testing Library（组件，jsdom）、Jest node 环境（服务端模块）、MSW（Keycloak 与 platform-service 桩，位于 `tests/support/msw/`）、Playwright（E2E，本轮未实现）。
- 目录：
  - `src/app/`：`(shell)/`（受保护页面：首页、`not-found`、`[...slug]` 兜底）、`login/`（登录入口与错误提示）、`auth/login`、`auth/callback`（Route Handler）、`api/me`
  - `src/components/`：`ui/`（shadcn 供应商代码，覆盖率排除）、`shell/`（侧边栏、顶栏、当前用户 Provider）、`home/`
  - `src/lib/`：服务端模块一律 `import "server-only"`：`config`、`audit/`、`oidc/`、`session/`、`service-client/`、`security/`、`problem`；`utils.ts` 为浏览器端也用的纯函数
  - `src/middleware.ts`：把原始路径写入 `x-pathname`，供守卫构造 `returnTo`
  - `src/styles/tokens.css`：设计令牌；布局弹性（flex/grid、`min-width: 0`），不写死整页宽度
  - `tests/{unit,support}/`、`e2e/`

## 命令（在 `platform/platform-web/` 下执行）

```bash
npm install          # 安装依赖
npm run dev          # 开发服务器
npm run lint         # lint
npm run typecheck    # 类型检查
npm run test         # 单元 / 组件测试
npm run test:cov     # 带覆盖率（行覆盖率 < 90% 则失败）
npm run build        # 生产构建
npm run e2e          # Playwright E2E（需要先启动 Keycloak、platform-service 与本应用）
npm run gen:api      # 由 platform-service 契约重新生成 src/lib/service-client/types.generated.ts
```

## 测试与覆盖率

- 测试先行（red → green → refactor）：新行为或缺陷修复先写会失败的测试。
- **覆盖率口径：行覆盖率 ≥ 90%**，工具 Jest 内置覆盖率（`coverageThreshold`），CI 同样执行。
- **排除路径**（只允许放不含业务逻辑的代码，终审在 PR 评审）：`src/components/ui/**`（shadcn 供应商代码）、`**/*.generated.ts`（OpenAPI 生成）、`**/*.d.ts`。
- ESM-only 依赖（`openid-client`、`jose`、`msw` 等）通过 `jest.config.mjs` 的 `transformIgnorePatterns` 白名单转换；新增 ESM-only 依赖导致 Jest 报 "Must use import to load ES Module" 时，把包名加入该白名单。

## 环境变量与示例配置

见 `.env.example`（仅占位值）。真实值只通过部署环境注入，禁止入库。缺少 `PLATFORM_OIDC_CLIENT_SECRET` 时，首次读取配置即抛错。

| 变量 | 说明 | 默认 |
|---|---|---|
| `PLATFORM_OIDC_ISSUER_URI` | Keycloak realm 的 issuer 地址 | 必填 |
| `PLATFORM_OIDC_CLIENT_ID` | OIDC 客户端 id | `s2u2m-platform` |
| `PLATFORM_OIDC_CLIENT_SECRET` | OIDC 客户端 secret（机密客户端） | 必填 |
| `PLATFORM_BASE_URL` | 本应用对外地址；用于回调地址与重定向；`https` 时 cookie 带 `Secure` | `http://localhost:3000` |
| `PLATFORM_SERVICE_URL` | platform-service 内网地址 | `http://localhost:8080` |
| `PLATFORM_SESSION_IDLE` | 空闲失效时长 | `30m` |
| `PLATFORM_SESSION_ABSOLUTE` | 绝对失效时长（同时用作会话 cookie 有效期） | `8h` |

## 已知限制

- 会话存放在进程内存、仅支持单实例；重启后所有人需重新登录（research R4）。换共享存储只需实现 `SessionStore`。
- 本阶段（US1–US3）未实现：E2E、窄屏适配（US4）。
- 会话强制：空闲 `PLATFORM_SESSION_IDLE`、绝对期 `PLATFORM_SESSION_ABSOLUTE` 在每次受保护页面/`/api/*` 请求时检查；访问令牌 30 秒内将过期时用 refresh token 续期，同一会话并发请求只续期一次。
- Keycloak 端会话结束或用户被禁用后，Platform 最迟在访问令牌有效期内（Keycloak 默认 1 分钟，可调）发现；期间已渲染的页面仍可见。Keycloak 暂不可达导致无法续期时不踢人，`/api/me` 返回 503，恢复后自动正常。
- 会话与续期的进行中状态都在进程内存、仅支持单实例（research R4、R5）。
- 未登录访问受保护页面由服务端 `redirect()` 返回 `307`（Next 对 GET 的临时重定向），语义与契约中的 302 等价。
- Keycloak 侧会话结束的发现延迟、`master` realm 与 `azp` 校验范围的风险见 spec/research（R5、R7）。

## 后期窄屏适配指南（占位）

当前只做桌面形态（≥ 1280px）。窄屏（导航抽屉、单列、表格横向滚动、390px 手机宽度）的设计稿形态与各组件接入点将在 US4 补充：入口为 `src/app/(shell)/layout.tsx`、`src/components/shell/*`、`src/components/home/*`，后期只加窄屏样式与交互，不改数据流。
