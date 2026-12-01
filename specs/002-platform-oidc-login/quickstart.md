# Quickstart: 本地跑通登录与退出，并验证

本文是**验证指南**，不含实现代码。目标是满足 SC-008：首次接入的人 1 小时内跑通完整流程。契约见 [contracts/platform-web-bff.yaml](contracts/platform-web-bff.yaml)（浏览器 ↔ platform-web）与 [contracts/platform-service-api.yaml](contracts/platform-service-api.yaml)（platform-web ↔ platform-service），实体见 [data-model.md](data-model.md)。

## 前置条件

- Java 21、Maven、Node.js LTS、Docker（端到端测试用的 Keycloak 容器）。
- 能访问 `https://oidc.s2u2m.com/`；`s2u2m` realm 中有客户端 `s2u2m-platform` 和一个测试账号。
- Keycloak 客户端 `s2u2m-platform`：**Client authentication 已开启、PKCE Method 已设为 S256**（2026-11-29 已在 Keycloak 控制台完成并保存）。仍需运维确认或补齐：
  - Valid redirect URIs 含 `http://localhost:3000/auth/callback`（部署时再加 `{PLATFORM_BASE_URL}/auth/callback`）；
  - Valid post logout redirect URIs 含 `http://localhost:3000/`；
  - 在 Credentials 页取 Client secret，只放 **platform-service** 的本地环境变量，不进仓库；platform-web 不需要它。

## 配置（环境变量，名称为约定，以各自 `.env.example` 为准）

platform-web：

| 变量 | 说明 | 示例/默认 |
|---|---|---|
| `PLATFORM_BASE_URL` | 对外地址（回跳与退出后回跳） | `http://localhost:3000` |
| `PLATFORM_SERVICE_URL` | platform-service 内网地址 | `http://localhost:8080` |
| `PLATFORM_SESSION_IDLE` / `PLATFORM_SESSION_ABSOLUTE` | 空闲 / 绝对时长 | `30m` / `8h` |

platform-service：

| 变量 | 说明 | 示例/默认 |
|---|---|---|
| `PLATFORM_OIDC_ISSUER_URI` | 令牌签发者，用于取 JWKS 与校验 `iss` | `https://oidc.s2u2m.com/realms/s2u2m` |
| `PLATFORM_OIDC_AUTHORIZED_PARTY` | 要求的 `azp`，同时是 client id | `s2u2m-platform` |
| `PLATFORM_OIDC_CLIENT_SECRET` | 客户端密钥（**必填，不入库**） | — |
| `PLATFORM_OIDC_ALLOWED_REDIRECT_URIS` | 登录回跳白名单（逗号分隔） | `http://localhost:3000/auth/callback` |
| `PLATFORM_OIDC_ALLOWED_POST_LOGOUT_REDIRECT_URIS` | 退出后回跳白名单（逗号分隔） | `http://localhost:3000/` |

缺少任一 `PLATFORM_OIDC_*` 时 platform-service 启动即失败；platform-web 不再有 OIDC 配置。

## 启动（本地）

```bash
cd platform/platform-service && mvn spring-boot:run      # 默认 8080
cd platform/platform-web && npm install && npm run dev   # 默认 3000，浏览器只访问它
```

## 验证场景

| # | 步骤 | 预期（对应） |
|---|---|---|
| 1 | 浏览器打开 `http://localhost:3000/` | 被引导到 Platform 登录页 `/login`；点击"使用 Keycloak 登录"后才跳转到 Keycloak 登录页（FR-001、US1-1） |
| 2 | 输入正确凭据 | 回到首页，顶栏显示姓名首字（FR-008、US1-2、SC-001） |
| 3 | 刷新、新开标签页 | 不再要求凭据（FR-005、SC-002） |
| 4 | 在 Keycloak 页输入错误凭据 | 停留在 Keycloak，显示其错误（US1-4） |
| 5 | 在 Keycloak 页取消，或登录后手动篡改回调的 `state` | 回到 Platform，显示"登录未完成/登录请求已失效"和重新登录入口（US1-5、FR-004、FR-007） |
| 6 | 头像菜单 → 退出登录 → 取消 | 确认框关闭，仍登录（US2-2） |
| 7 | 头像菜单 → 退出登录 → 确认退出 | 回到入口页；后退/直接访问 `/` 都要求重新登录；再次登录需重新输入凭据（US2-3..5、SC-003） |
| 8 | 登录后在 Keycloak 管理台结束该用户会话；等其访问令牌过期后刷新 | 被引导重新登录（US3-1，延迟见 R5） |
| 9 | 把 `returnTo` 改成 `//evil.example`，走登录 | 登录后回到 `/`，不跳外站（R6） |
| 10 | 用 curl 直接请求 platform-service `/api/v1/me`：不带令牌、带过期令牌、带别的客户端申请的令牌 | 都返回 401（FR-009） |
| 11 | 在 1280/1440/1920 宽度下完整走一遍 | 内容完整、无横向滚动（SC-006） |
| 12 | 检查两个服务的日志 | 无密码、令牌、授权码（SC-007） |

## 自动化验证

```bash
cd platform/platform-service && mvn verify          # 单元 + 集成 + 覆盖率 ≥ 90% + 格式检查
cd platform/platform-web && npm run lint && npm run typecheck && npm run test:cov && npm run build
cd platform/platform-web && npm run e2e             # Playwright：真实 Keycloak 容器 + 真实 platform-service，三种桌面宽度 + axe
```

## 已知限制（本期）

- 会话存放在 platform-web 进程内存：重启后需重新登录；只支持单实例（R4）。
- Keycloak 端会话被结束后，Platform 最迟在 Keycloak 访问令牌有效期内发现（R5）。
- realm 为 `s2u2m`；任何能在该 realm 登录的用户都可进入，暂无角色检查（spec 的 Assumptions 与风险提示）。
- platform-service 用 `azp` 校验令牌的签发对象；将来有多个客户端调用它时应改为在 Keycloak 配置 audience 后校验 `aud`（R7）。
