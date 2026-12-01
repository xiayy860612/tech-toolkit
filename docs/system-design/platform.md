# platform：平台管理后台（架构与实现）

状态：与代码同步（2026-11-30）。需求与领域见 [`docs/achieve-specs/platform.md`](../achieve-specs/platform.md)；决策依据、备选与风险见 `specs/002-platform-oidc-login/research.md`（R1–R9）；接口契约见 `specs/002-platform-oidc-login/contracts/`。

## 总览

```text
浏览器 ──(同源，HttpOnly 会话 cookie)──▶ platform-web（Next.js：界面 + BFF）
                                              │  ├─ /api/v1/oidc/*（匿名，内网）──▶ platform-service（OIDC 机密客户端，持有 client secret）──▶ Keycloak（realm s2u2m）
                                              │  └─ Bearer <访问令牌> ──▶ platform-service（资源服务器）
                                              │                                  └─ 校验令牌（JWKS、iss、exp、azp）
```

- 只有 platform-web 对外暴露；platform-service 仅在内网被 platform-web 访问，浏览器从不直接调用它。
- 令牌（access、refresh、id）只存在 platform-web 服务端的会话里，不进入浏览器、日志或响应。

## platform-web

Next.js 15（App Router）、React 19、Tailwind CSS 4、shadcn/ui 风格组件。不再依赖 `openid-client`，也不持有任何 OIDC 配置。目录与命令见 `platform/platform-web/AGENTS.md`。

| 模块（`src/`） | 职责 |
|---|---|
| `app/login/` | 专门登录页：登录方式列表（目前只有 Keycloak）、`?error=` 提示、已登录则重定向到 `returnTo` |
| `app/auth/login`、`app/auth/callback` | 发起 OIDC 登录（生成 `state`/`nonce`/PKCE，写 LoginAttempt cookie）、处理回跳（校验、换令牌、新建会话） |
| `app/auth/logout` | 退出：同源与自定义头校验，销毁会话，返回 Keycloak 退出地址 |
| `app/api/me` | 浏览器取当前用户：经会话强制与续期后，带令牌调用 platform-service |
| `app/(shell)/` | 受保护页面（首页、404、兜底）；`layout.tsx` 守卫无会话时重定向到 `/login?returnTo=…` |
| `middleware.ts` | 把原始路径写入 `x-pathname`（覆盖客户端同名头），供守卫构造 `returnTo` |
| `lib/session/` | `SessionStore` 窄接口与内存实现；`enforce.ts` 统一入口（绝对期、空闲期、记活动、续期）；`expire.ts` 失效的唯一出口并写审计 |
| `lib/oidc/` | 经 `service-client/oidc.ts` 调 platform-service 的 OIDC 接口、LoginAttempt cookie（只存 service 返回的不透明 attempt 与 returnTo，web 无密钥）、续期（`refresh.ts`，同一会话只有一次进行中的续期）、退出地址 |
| `lib/service-client/` | 调 platform-service：Bearer 转发、错误映射（401 → 会话失效，网络/5xx → 503）；类型由契约生成 |
| `lib/security/` | `return-to.ts`（路径校验）、`same-origin.ts` |
| `lib/audit/` | 结构化审计日志，敏感字段剔除 |
| `components/layout/` | `Shell`、`ContentArea`、`CardGrid`、`TableContainer`：弹性布局原语，为窄屏预留 |

服务端模块一律 `import "server-only"`，避免机密进入浏览器包。

## 关键流程

**登录**：受保护页面无会话 → `/login?returnTo=…` → 用户点"使用 Keycloak 登录" → `/auth/login`（校验 returnTo，调 service `/oidc/login` 取授权 URL 与 attempt，写 LoginAttempt cookie）→ Keycloak → `/auth/callback`（调 service `/oidc/token`，由 service 校验 `state`、`nonce`、PKCE 并换令牌；销毁 LoginAttempt，新建会话与会话 cookie）→ `returnTo`。

**每次请求（受保护页面与 `/api/*`）**：`resolveSession` 先查绝对期（8 小时）与空闲期（30 分钟），失效则销毁会话并写 `session_expired`；再记活动；最后访问令牌 30 秒内将过期则续期。续期被拒（`invalid_grant`）销毁会话；网络错误、5xx 等保留会话并返回 `unavailable`（`/api/me` 为 503）。

**退出**：`POST /auth/logout` 通过同源与自定义头校验后，先构造 Keycloak 退出地址（失败返回 503 并保留会话），再销毁会话、清 cookie、写 `logout`，返回 `redirectUrl`（含 `id_token_hint` 与固定的 `post_logout_redirect_uri` = `{PLATFORM_BASE_URL}/`）。前端整页跳转；Keycloak 结束其会话后回到 `/`，因已退出被重定向到 `/login`。

## platform-service

Spring Boot 4.1、Spring Security 7（`oauth2-resource-server`）、Java 21。无状态，无会话、cookie、CSRF。同时是 OIDC 机密客户端（2026-12-01 起）：`oidc` 包提供匿名接口 `/api/v1/oidc/{login,token,refresh,logout-url}`；state/nonce/PKCE 由 service 生成并封入 AES-256-GCM 的 attempt（密钥由 client secret 派生，带 10 分钟有效期），回跳与退出后回跳地址走精确匹配白名单。这些接口只能在内网暴露。

| 包（`tech.toolkit.platform`） | 职责 |
|---|---|
| `config` | `SecurityConfig`（资源服务器链）、`PlatformJwtValidators`（`iss`、`exp`/`nbf`、自定义 `azp`）、`LazyJwtDecoder`（首次收到令牌才发现 JWKS，失败不缓存，避免 Keycloak 暂不可达时阻断启动）、`PlatformProperties`（缺 issuer 或 authorized-party 即启动失败） |
| `user` | `GET /api/v1/me`：`displayName`（`name` 非空用之，否则 `username`，不得为空）、`initial`（按 Unicode code point 取首字符，长度 1–4） |
| `audit` | 拒绝原因枚举与监听；只记原因，不记令牌 |

401 响应为 RFC 9457 `application/problem+json`，带 `WWW-Authenticate: Bearer`；`/actuator/health` 免令牌且只含状态。

## 安全措施汇总

| 威胁 | 措施 |
|---|---|
| 令牌被页面脚本窃取（XSS） | 令牌只在服务端；会话 cookie `HttpOnly`、`SameSite=Lax`、HTTPS 下 `Secure` |
| 跨站请求伪造 | 退出为 POST，校验 `Origin`/`Sec-Fetch-Site` 同源并要求自定义头；GET 不改变状态；service 只收 Bearer，无 cookie 面 |
| 开放重定向 | `returnTo` 只接受单个 `/` 开头的站内路径；退出回跳地址固定取自配置 |
| 授权码拦截与回跳伪造 | PKCE（S256）、`state`、`nonce`；LoginAttempt 10 分钟有效，一次性 |
| 会话固定 | 登录成功新建会话 id（≥128 位随机） |
| 令牌受众 | service 校验 `iss`、签名、`exp`、`azp`（见限制） |
| 日志泄露 | 审计只含事件、用户标识、原因、时间、请求 id；日志卫生测试覆盖 |
| 机密入库 | client secret 只在 platform-service 的环境变量，platform-web 不持有；`.env.local` 被 git 忽略；`security:check` 脚本复核浏览器包与仓库 |

## 配置

platform-web：`PLATFORM_BASE_URL`、`PLATFORM_SERVICE_URL`、`PLATFORM_SESSION_IDLE`（默认 30m）、`PLATFORM_SESSION_ABSOLUTE`（默认 8h）。platform-service：`PLATFORM_OIDC_ISSUER_URI`、`PLATFORM_OIDC_AUTHORIZED_PARTY`（同时是 client id）、`PLATFORM_OIDC_CLIENT_SECRET`、`PLATFORM_OIDC_ALLOWED_REDIRECT_URIS`、`PLATFORM_OIDC_ALLOWED_POST_LOGOUT_REDIRECT_URIS`（均必填）。均见各子项目 `.env.example`（只放占位值）。

Keycloak 侧：客户端 `s2u2m-platform` 为机密客户端并要求 PKCE（S256）；Valid redirect URIs 含 `{PLATFORM_BASE_URL}/auth/callback`，Valid post logout redirect URIs 含 `{PLATFORM_BASE_URL}/`。

## 生产部署

- **同源**：线上环境只有 platform-web 对外，浏览器只访问它所在的那一个域名；页面、`/api/*`、`/auth/*` 都在这一个 origin 下，所以没有 CORS，会话 cookie 与同源校验都按同源工作。入口层（网关 / Ingress）只把流量转给 platform-web。
- **通过 web 调用 service**：浏览器从不直接访问 platform-service。platform-web 在服务端用内网地址（`PLATFORM_SERVICE_URL`，容器网络里如 `http://platform-service:8080`，不能是 `localhost`）带用户访问令牌调用 service；service 不发布到公网，只允许来自 platform-web 的内网访问。以后新增的业务接口也遵循同样路径：浏览器 → platform-web 的接口或页面 → platform-service。
- **镜像**：两个子项目各有 `Dockerfile` 与 `.dockerignore`（见各自 `AGENTS.md` 的 Docker 小节）；机密只在运行时通过环境变量注入，镜像里没有任何秘密。platform-web 只能运行一个实例（会话在内存）。
- **Keycloak**：`s2u2m-platform` 客户端需登记生产域名的回跳地址 `https://<域名>/auth/callback` 与退出后回跳地址 `https://<域名>/`；`PLATFORM_BASE_URL` 设为该 https 地址，会话 cookie 因此带 `Secure`。
- 本机已用 Docker 网络跑通：web 与 service 两个容器、service 不对宿主机发布端口，对真实 `s2u2m` realm 完成登录。

## 已知限制与后续

- 会话在内存、单实例（换 Redis 等只需实现 `SessionStore`）。
- 发现 Keycloak 侧失效最迟延迟一个访问令牌有效期；实时需 back-channel logout（后续）。
- `azp` 校验后续可换成 Keycloak audience + `aud` 校验，或令牌交换。
- 窄屏适配：结构已预留，接入点见 `platform/platform-web/AGENTS.md`「后期窄屏适配指南」。
- 自动化端到端用测试用假 IdP；对真实 Keycloak 容器的版本延后。
