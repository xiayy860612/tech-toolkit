# platform：平台管理后台（已落地的需求与领域）

状态：已实现登录、首页、退出（2026-11-30）。登录与退出已对真实 Keycloak 的 `s2u2m` realm 手动验证；对真实 Keycloak 的自动化端到端用例尚未建（现有 e2e 使用测试用假 IdP）。过程性文档与决策依据在 `specs/002-platform-oidc-login/`（spec、plan、research R1–R9、data-model、tasks、quickstart、contracts）；架构与实现见 [`docs/system-design/platform.md`](../system-design/platform.md)。

## 它是什么

`platform/` 是平台的管理后台，由两个独立子项目组成：

- **platform-web**：管理后台的 Web 应用，同时是它自己的 BFF（Backend For Frontend）：提供浏览器界面，并在服务端与 Keycloak 完成登录、维护登录状态、代表用户调用 platform-service。浏览器只与 platform-web 通信。
- **platform-service**：管理后台的业务服务（OIDC 机密客户端 + 令牌会话服务）。持有 OIDC client secret 与全部令牌，为 platform-web 生成登录地址、换令牌、续期并维护会话；业务接口只接受 `Authorization: Session <会话 id>`，取用访问令牌前再校验其合法性。platform-web 不持有任何 OIDC 密钥或令牌（2026-12-01 起）。本期只有"当前用户"。

身份由 Keycloak（`https://oidc.s2u2m.com/`，realm `s2u2m`，客户端 `s2u2m-platform`）统一提供。Platform **不保存、不校验用户密码**，凭据只在 Keycloak 的登录页输入。

## 统一语言

| 术语 | 含义 |
|---|---|
| 登录页 | Platform 自己的专门页面 `/login`。提供"使用 Keycloak 登录"入口，也承载登录失败/取消/过期的提示 |
| 登录会话（Platform Session） | 登录成功后 platform-service 在服务端为用户维持的状态，保存令牌；platform-web 与浏览器只持有不透明的会话 id（cookie）。空闲 30 分钟、绝对 8 小时失效 |
| 登录请求（Login Attempt） | 用户被引导去 Keycloak 期间的一次性状态（`state`、`nonce`、PKCE 校验值、`returnTo`），10 分钟内有效 |
| `returnTo` | 登录成功后回到的站内相对路径，只接受以单个 `/` 开头的路径，非法值回落 `/` |
| 会话转发 | platform-web 在服务端带会话 id 调用 platform-service，由 service 取出并校验访问令牌，据此得到用户 |

## 现在能做什么

**登录**
- 未登录访问任何受保护页面 → 重定向到登录页 `/login?returnTo=<原路径>`，**不会**自动跳 Keycloak；用户在登录页点"使用 Keycloak 登录"后才跳转。已登录用户访问登录页直接进入原路径。
- 授权码 + PKCE（S256）+ `state` + `nonce`（由 platform-service 生成并校验）；回跳校验失败（缺失、不匹配、超过 10 分钟）提示"登录请求已失效"并可重试；用户取消、Keycloak 不可达、其他失败分别有中文提示。
- 登录成功后新建会话（防会话固定），回到经校验的 `returnTo`。刷新或新开标签页无需重新登录。
- 任何能在该 realm 成功登录的用户都能进入后台，暂无角色检查。

**首页**（桌面形态）
- 侧边栏、顶栏（含头像菜单）、欢迎语、指标卡片、近 7 日登录趋势图、快捷操作、最近登录事件表格。**这些数据本期都是示例数据，页面上有"示例数据"标注**，尚未接入真实统计。

**退出**
- 头像菜单 → 退出登录 → 确认框（取消 / 确认退出）。确认后同时结束 Platform 会话与 Keycloak 会话，回到登录页。退出后后退或直接访问都不能看到受保护内容，再次登录需要重新输入凭据。
- 退出请求必须同源且带自定义请求头；回跳地址固定取自配置，不接受请求参数。platform-service 不可用时仍清除浏览器 cookie 并回到登录页，service 侧会话待其空闲/绝对期自然失效。

**登录状态与过期**
- 空闲 30 分钟、绝对 8 小时失效；每次页面或接口请求计为活动。
- 由 platform-service 执行：访问令牌 30 秒内将过期时用 refresh token 续期；Keycloak 明确拒绝（`invalid_grant`）才结束会话（401）；Keycloak 暂时不可达导致续期失败**不踢人**（令牌未过期仍可用，否则 502，`/api/me` 返回 503），恢复后自动正常。同一会话同时只有一次进行中的续期。
- 界面遇到 401 弹出"登录已过期，请重新登录"提示框，入口指向登录页。

**platform-service**
- `GET /api/v1/me`：带 `Authorization: Session <id>`，由会话中的访问令牌得到当前用户（`sub`、`username`、`displayName`、`email`、`initial`）。校验会话（空闲/绝对期、续期）与令牌签名、`iss`、`exp`/`nbf`、`azp`（须为 `s2u2m-platform`）。401 输出 RFC 9457 且带 `WWW-Authenticate: Session`；Keycloak 暂不可达且令牌已过期为 502。
- 匿名接口 `/api/v1/oidc/login`、`/api/v1/oidc/session`（换会话，只返回会话 id 与 `sub`）与带会话的 `/api/v1/oidc/logout`；仅内网可达。
- 拒绝原因只记枚举（`expired`、`bad_issuer`、`bad_azp`、`bad_signature`、`missing`、`session`），日志不含令牌与会话 id。

**审计与日志**：platform-web 记录 `login_success`、`login_failure`、`logout`、`session_expired`，platform-service 记录 `token_rejected`；字段只有事件、用户标识、原因、时间与请求 id，不含密码、令牌、授权码。

## 边界与已知限制

- **不含**：用户/应用/角色等管理功能本身、角色与细粒度权限、自助注册、找回密码、MFA 配置（由 Keycloak 侧承担）、窄屏（手机、平板）适配（设计稿已有形态，结构已为其预留，后期只加窄屏样式与交互）。
- 会话存放在 platform-service 进程内存：重启后所有人需重新登录，只支持单实例。换共享存储只需实现 `SessionStore`。会话 id 是 bearer 凭据，service 必须仅内网可达。
- Keycloak 侧结束会话或禁用用户后，Platform 最迟在 Keycloak 访问令牌有效期内（默认 1 分钟，可由 Keycloak 管理员调整）发现，期间已渲染的页面仍可见。
- platform-service 用 `azp` 判断令牌是否颁发给 Platform（而非 `aud`）。将来有多个客户端调用它时，应改为在 Keycloak 配置 audience 后校验 `aud`。
- 任何能在该 realm 登录的账号都能进入后台，范围只靠 Keycloak 侧控制谁有账号。
- 受保护页面未登录时重定向是 307（Next 对 GET 的临时重定向），与契约中的 302 语义等价。
- 自动化端到端用例用测试用假 IdP 与假 service，不连真实 Keycloak。

## 需求与验收对照

| 需求 | 验收 |
|---|---|
| FR-001、FR-003、FR-005、FR-006a | platform-web `protected-access`、`login-page` 单元测试，e2e `login.spec` |
| FR-002、FR-004、FR-007 | `oidc-login`、`oidc-callback` 单元测试 |
| FR-006、FR-008、FR-009 | platform-service `TokenValidationTest`、`MeControllerTest`；web `service-client`、`api-me` |
| FR-010、SC-010、SC-011、FR-025、FR-026 | service `SessionServiceTest`（超时、续期、并发）、`TokenValidationTest`，web `protected-access`、`api-me` 单元测试，e2e `expiry.spec` |
| FR-011 | 会话 cookie 属性断言（`oidc-callback`）、`same-origin` 与 `logout` 单元测试 |
| FR-012–FR-015、SC-003 | `logout`、`user-menu`、`logout-dialog` 测试，e2e `logout.spec`；真实 Keycloak 手动验证 |
| FR-016–FR-018、SC-006、SC-009 | `layout-structure` 单元测试，e2e `layout.spec`、`a11y.spec` |
| FR-019、FR-020 | 两个子项目的 AGENTS.md 与 `.env.example` |
| FR-021、SC-007 | platform-web 与 platform-service 的 `log-hygiene` 测试 |
