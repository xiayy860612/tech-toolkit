# Data Model: 平台管理后台登录与退出

本期**没有数据库**。以下是运行时实体及状态。会话与登录请求由 **platform-web 服务端**持有；**platform-service 无状态**，只处理每次请求携带的令牌。

## PlatformUser（当前用户视图，由 platform-service 产出）

来源：已校验的访问令牌 claim；只用于展示，不保存。

| 字段 | 类型 | 规则 |
|---|---|---|
| `sub` | string | Keycloak 用户稳定标识；必有 |
| `username` | string | `preferred_username`；必有 |
| `name` | string \| null | 全名，可空 |
| `email` | string \| null | 可空 |
| `displayName` | string | 派生：`name` 非空则用之，否则 `username`；不得为空 |
| `initial` | string | 派生：`displayName` 的第一个字符（头像首字） |

`GET /api/v1/me` 返回全部以上字段（除 `name`，`displayName` 已覆盖）：`sub`、`username`、`displayName`、`email`、`initial`。

## PlatformSession（登录会话，platform-web 服务端）

| 字段 | 类型 | 规则 |
|---|---|---|
| `id` | opaque string | 会话 cookie 的值（≥128 位随机）；登录成功时**新建**（防会话固定） |
| `createdAt` | RFC 3339 时间 | 登录成功时记录；`now - createdAt ≥ 8h` 则失效 |
| `lastAccessedAt` | RFC 3339 时间 | 每次受保护页面请求或 `/api/*` 请求更新；空闲 ≥ 30 分钟则失效 |
| `accessToken` / `accessTokenExpiresAt` | 服务端保存 | 即将过期（30 秒内）时用 refresh token 续期（R5） |
| `refreshToken` | 服务端保存 | 续期被拒 → 会话失效 |
| `idToken` | 服务端保存 | 仅用于退出时的 `id_token_hint` |

**令牌只存在 platform-web 服务端，不出现在任何响应、日志或浏览器端。**

### 状态

```text
(无) --登录成功--> ACTIVE
ACTIVE --空闲 ≥30 分钟 | 创建 ≥8 小时 | 续期被拒 | platform-service 判令牌无效 | 用户确认退出--> ENDED
ENDED --（页面请求）--> 302 到登录；（API 请求）--> 401
```

`ENDED` 的会话立即丢弃，不保留。

## LoginAttempt（登录请求，platform-web 服务端）

用户被引导到 Keycloak 期间的一次性状态，以另一个临时 cookie（`HttpOnly`，≤10 分钟）关联。

| 字段 | 类型 | 规则 |
|---|---|---|
| `state` | opaque string | 随机，回跳时必须一致 |
| `nonce` | opaque string | 写入授权请求，校验 ID token 的 `nonce` |
| `codeVerifier` | opaque string | PKCE，只在服务端；授权请求只发 `code_challenge`（S256） |
| `returnTo` | string | 经 R6 校验的站内相对路径；缺省 `/` |
| `createdAt` | RFC 3339 时间 | 超过 10 分钟作废，回跳时提示"登录请求已失效" |

回跳成功、失败或超时，`LoginAttempt` 都立即销毁。

**并发登录**：同一浏览器只有一个 LoginAttempt cookie，后发起的登录覆盖先发起的。先发起的标签页回跳时 `state` 不匹配，按"登录请求已失效"（`request_expired`）处理并可重试；后发起的正常完成。

## 审计 / 运维事件（只写日志）

字段：`event`、`sub`（若已知）、`reason`（枚举）、`ts`、`requestId`。

- platform-web 记录：`login_success`、`login_failure`、`logout`、`session_expired`。
- platform-service 记录：`token_rejected`（原因枚举：`expired`、`bad_issuer`、`bad_azp`、`bad_signature`、`missing`）。

**不得包含**密码、令牌、授权码、`state`/`nonce` 的值。
