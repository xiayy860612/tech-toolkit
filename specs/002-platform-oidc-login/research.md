# Research: 平台管理后台登录与退出

每项按"决定 / 理由 / 备选"记录。无遗留 NEEDS CLARIFICATION；R7 有一项需在 Keycloak 侧确认（不阻塞设计）。

> **2026-12-01 变更（R10、R11）**：OIDC 密钥、登录协议与令牌会话迁入 platform-service，见文末 R10、R11（R11 取代 R10 中"/token 返回令牌、web 保存会话"的部分）；下文 R1 中"web 是 OIDC 机密客户端"、R7 中"secret 写入 `PLATFORM_OIDC_CLIENT_SECRET`（web）"均以 R10 为准。

## R1 架构：platform-web 是 BFF，platform-service 是业务服务

- **决定**：
  - platform-web（Next.js）的服务端部分是 OIDC 机密客户端：处理登录、回调、会话、续期、退出；令牌（access、refresh、id）只存在服务端；浏览器只持有 `HttpOnly; Secure; SameSite=Lax` 会话 cookie。
  - platform-service 是 OAuth 2.0 资源服务器：只校验 `Authorization: Bearer` 令牌并提供业务接口；无状态，无登录页、无会话、无 cookie、无 CSRF。
  - 浏览器只访问 platform-web；platform-web 在服务端用用户的访问令牌调用 platform-service（令牌代理，token relay）。platform-service 仅在内网可达。
- **理由**：满足 FR-011（令牌不可被页面脚本读取）；职责清晰：身份与会话归 BFF，业务归业务服务，后续每个管理功能只在 service 加端点、在 web 加页面；与 OAuth 2.0 for Browser-Based Apps 的 BFF 推荐一致。
- **备选**：SPA 直连 service 并自持令牌（XSS 可窃取令牌）、service 自己做 BFF（用户已明确不选）——不选。

## R2 platform-web 技术栈：Next.js（App Router）

- **决定**：TypeScript + Next.js 15 + React 19 + Tailwind CSS 4 + shadcn/ui；OIDC 用 `openid-client`；服务端模块 `import "server-only"`；Jest + RTL + MSW + Playwright + axe。
- **理由**：BFF 与界面合一，同一进程内完成"页面渲染 + 登录协议 + 调 service"，部署简单；服务端渲染在未登录时可直接在服务端 302 到登录（FR-001），无需先加载页面；与仓库另一分支已用过的 platform-web 技术栈一致（Next.js 15 + shadcn/ui + Jest）。
- **备选**：Vite SPA + 单独 BFF 进程（多一个进程）；Auth.js（会话默认存加密 cookie，令牌较大时分片，退出与"续期被拒即作废会话"需绕开其默认行为，反而更绕）——不选。

## R3 platform-service 技术栈

- **决定**：Java 21 + Spring Boot 4.1 + Spring Security 7 `oauth2-resource-server`，Maven，Spotless、JaCoCo、ArchUnit；与 `auth/` 同栈。
- **理由**：资源服务器校验（签名、`iss`、`exp`、自定义 `azp` 断言）是 Spring 的标准能力，几乎不需要手写；团队与 CI 复用现有 Java 约定。
- **备选**：Node 业务服务——引入第二种服务端栈，不选。

## R4 会话存储（platform-web）：进程内存

- **决定**：会话放在 platform-web 服务进程内存，以不透明随机 id 为 cookie 值；单实例部署；读写封装在一个窄接口后面，将来换 Redis 只改实现。
- **理由**：管理后台低并发；不引入数据库与缓存可显著减少本期部署（YAGNI）。令牌较大，放加密 cookie 会超出 4KB 限制。
- **代价**：platform-web 重启后所有人需重新登录；不支持多实例负载（需粘性会话或共享存储）。写入 AGENTS.md 与 quickstart"已知限制"。
- **备选**：Redis / 数据库会话（本期过重）；加密 cookie 存令牌（体积与撤销问题）——不选。

## R5 登录状态与 Keycloak 状态的同步（FR-010、US3）

- **决定**：
  - 空闲 30 分钟、绝对 8 小时由 platform-web 会话执行；每次受保护页面请求或 `/api/*` 请求计为活动并重置空闲计时，创建时间不变（SC-010）。
  - 每次调用 platform-service 前，若访问令牌已过期（或将在 30 秒内过期），用 refresh token 向 Keycloak 续期；续期被拒（`invalid_grant`）即作废会话，页面请求 302 到登录，API 请求返回 401。续期因网络错误或 Keycloak 不可达而失败时**不作废会话**：`/api/me` 返回 503（`service_unavailable`），Keycloak 恢复后下一次请求即正常。
  - platform-service 对令牌过期或无效返回 401，platform-web 视为"需要重新登录"。
- **限制**：发现 Keycloak 侧会话结束/用户被禁用的延迟最长为访问令牌有效期（Keycloak 默认 1 分钟，可由 Keycloak 管理员调整），此期间已渲染的页面仍可见；可接受。
- **备选**：Keycloak back-channel logout（实时，但要额外端点与 Keycloak 配置）——作为后续增强。

## R6 CSRF 与 returnTo 安全（platform-web）

- **决定**：
  - 会话 cookie `SameSite=Lax`；所有会改变状态的请求（退出）使用 POST，并校验 `Origin`/`Sec-Fetch-Site` 为同源，同时要求自定义头（双保险）；GET 请求绝不改变状态。
  - returnTo：只接受以单个 `/` 开头的站内相对路径；拒绝 `//`、带协议或主机的值；不合法时回落到 `/`。
  - 退出后回跳（FR-015）：`post_logout_redirect_uri` 固定为配置值，不接受请求参数。
- **理由**：防开放重定向与跨站请求伪造；platform-service 因为只收 Bearer 令牌且不依赖 cookie，天然没有 CSRF 面。

## R7 Keycloak 客户端与令牌受众（需运维确认）

- **决定**：
  - 客户端 `s2u2m-platform`（`s2u2m` realm）配置为**机密客户端**（Client authentication 开启，取 secret）、授权码流程、PKCE S256；Valid redirect URIs：`{PLATFORM_BASE_URL}/auth/callback`；Valid post logout redirect URIs：`{PLATFORM_BASE_URL}/`；本地开发再登记 `http://localhost:3000/...` 同样两条。
  - platform-service 校验：签名（issuer 的 JWKS）、`iss` = `https://oidc.s2u2m.com/realms/s2u2m`、`exp`/`nbf`，以及自定义断言 `azp` = `s2u2m-platform`（令牌确由 Platform 的客户端申请，满足"颁发给 Platform"）。
- **待确认**：`s2u2m-platform` 现在是否是机密客户端、有无 secret；secret 只写部署环境变量 `PLATFORM_OIDC_CLIENT_SECRET`。
- **备选**：在 Keycloak 加 audience mapper，令牌 `aud` 含 `s2u2m-platform-service` 再校验 `aud`（更标准，将来多个客户端调用 service 时推荐；本期需要 Keycloak 额外配置，先用 `azp`）。
- **风险提示**：本期任何能在 `s2u2m` realm 成功登录的账号都能进入 Platform，没有角色检查，所以应通过只给确需进入后台的人开账号来控制范围；后续建议启用角色检查。realm 原为 Keycloak 自带的管理 realm `master`，2026-11-30 起改用独立的 `s2u2m` realm，避免 Keycloak 管理员账号与 Platform 用户混在一起。issuer 为 `https://oidc.s2u2m.com/realms/s2u2m`。

## R8 用户展示信息的来源

- **决定**：platform-web 不自己解析令牌取用户信息，而是调用 platform-service `GET /api/v1/me`，由 service 从已校验的访问令牌 claim 得到 `sub`、`preferred_username`、`name`、`email`，派生 `displayName`（`name` → `preferred_username` 兜底）与头像首字（FR-008、边界"名字缺失"）。ID token 只用于退出时的 `id_token_hint`。
- **理由**：用户视图的规则只在 service 一处，后续换角色等信息也在此扩展；令牌不会出现在任何响应里。
- **备选**：BFF 自己读 ID token——规则会在 web 和 service 各有一份，不选。

## R9 测试策略

- **决定**：
  - platform-web：服务端模块（会话空闲/绝对期、续期、returnTo、退出、Origin 校验）用 Jest 单元测试，Keycloak 与 platform-service 用 MSW 模拟；组件用 RTL；Playwright 在真实 Keycloak 容器（realm 导入 + 测试用户）+ 真实 platform-service 上跑"登录 → 首页 → 退出 → 重新登录需凭据"，三种桌面宽度 + axe。
  - platform-service：用本地 JWKS 签发测试令牌，覆盖合法、过期、错误 `iss`、错误 `azp`、签名错误、缺失令牌；验证 401 的 RFC 9457 输出；日志不含令牌。
  - 覆盖率：两个子项目均 ≥ 90%（行覆盖率）。
- **理由**：测试先行；既有快速单元测试，又有一次真实调用链验证，避免"只在模拟里通过"。

## R10 OIDC 密钥与登录协议迁入 platform-service（2026-12-01 变更）

- **决定**：
  - client secret、client-id、issuer、回跳地址白名单只配置在 platform-service（环境变量）；platform-web 不再有任何 OIDC 配置（FR-022）。
  - platform-service 提供匿名接口：`POST /api/v1/oidc/login`（返回授权 URL + 加密 attempt）、`/token`（授权码换令牌）、`/refresh`（续期）（FR-023）。
  - state、nonce、PKCE verifier 由 service 生成，封进 attempt（AES-256-GCM，带 TTL，密钥由 client secret 派生，不新增 secret）；web 只把 attempt 放进 cookie 并在回调时原样回传。service 保持无状态、无数据库（FR-024）。
  - web 的会话 cookie 密钥不再依赖 client secret；若现状依赖，则改用 web 独立配置项（实现时核对）。
- **理由**：secret 只在一处维护；web 变为纯 BFF，无密码学与协议细节；service 无状态约定不变。
- **备选**：A) web 生成 state/PKCE、service 仅拼 URL——web 需新增专用 cookie 密钥，service 需信任 web 传入的 nonce/verifier；B) service 服务端保存登录请求——需引入存储，与无状态冲突。均不选。
- **风险**：新接口匿名可调用（token/refresh 本身需有效 code+attempt 或 refresh token），service 必须仅内网可达；如需再加固，另加 service-to-service 鉴权。service 角色由"纯资源服务器"变为"资源服务器 + OIDC 机密客户端"，`docs/` 中对应表述在 T106 同步。

## R11 令牌与会话迁入 platform-service（2026-12-01 第二次变更，取代 R10 的令牌回传部分）

- **决定**：
  - 授权码换到的令牌只存于 platform-service 的内存会话；`/api/v1/oidc/session` 只返回不透明会话 id（≥256 位随机），web 把它存进 `HttpOnly` cookie。
  - 不再提供对外的 `/refresh`；续期由 service 在使用会话时自动完成（访问令牌剩余不足 30 秒即续；同一会话并发续期只有一次进行）。续期被 Keycloak 拒绝则销毁会话（401）；Keycloak 暂不可达则保留会话（502，不踢人）。
  - 业务接口（`/api/v1/me` 等）改用 `Authorization: Session <id>` 鉴权：service 查会话、必要时续期，再按 `PlatformJwtValidators` 校验访问令牌后取用户信息。原 Bearer JWT 资源服务器通道移除。
  - 空闲 30 分钟、绝对 8 小时由 service 配置（`PLATFORM_SESSION_IDLE`、`PLATFORM_SESSION_ABSOLUTE`），web 不再有这两项。
  - 会话存储走 `SessionStore` 接口，先用内存实现（单实例）。attempt 仍是无状态的加密凭据。
- **理由**：令牌不再离开 service，消除 web↔service 链路上令牌明文传输与 web 进程持有 refresh token 的风险，也去掉了对外的 `/refresh`。
- **代价**：service 从无状态变为有（内存）状态；重启丢会话、不能多实例；会话 id 是 bearer 凭据，service 仍必须仅内网可达，建议后续加 service-to-service 鉴权。
- **后期扩展（本期不做）——外部服务直接调用**：外部服务按机器对机器处理，不使用会话 id。届时在 Keycloak 为每个外部服务注册客户端，用 client credentials 取 JWT，service 新增一条独立的 Bearer 资源服务器过滤链（按路径前缀与会话链分开，互不通用）；校验由 `azp` 改为 `aud`（需 Keycloak audience mapper，见 R7 备选），并按 scope/role 限制每个调用方可调接口；网关只转发外部路径，`/api/v1/oidc/**` 与会话接口保持仅内网；审计记录调用方 `azp`，限流按客户端区分。现在移除 Bearer 通道不妨碍这件事：它是新增一条链，不是改动现有的会话链。外部接口届时使用独立路径前缀（如 `/external/v1/**`），不在本期定义。
- **备选**：Redis/DB 持久化（依赖与部署更重，后续再换）；保留 Bearer 通道并存（多一条鉴权路径）——均不选。
