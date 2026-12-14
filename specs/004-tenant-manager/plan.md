# Implementation Plan: tenant-manager

**Spec**: [spec.md](spec.md) · **Data**: [data-model.md](data-model.md) · **Contract**: [contracts/tenant-manager-api.yaml](contracts/tenant-manager-api.yaml) · **Research**: [research.md](research.md)

## 技术上下文

| 子项目 | 技术 | 目录 |
|---|---|---|
| tenant-manager | Java 21、Spring Boot 4.1、Spring Authorization Server（Spring Security 7）、JPA、Flyway、PostgreSQL、Maven | `control-plane/tenant-manager` |
| platform-admin | TypeScript、Next.js 15（App Router）、React 19、Tailwind 4、jose（手写授权码 + PKCE 客户端）、zod | `control-plane/platform-admin` |

测试：后端 JUnit + MockMvc + Testcontainers（Postgres）+ ArchUnit + JaCoCo + Spotless；前端 Jest + RTL + MSW（按契约）+ Playwright + axe。覆盖率口径：行覆盖率 ≥ 90%。

## 整体架构

```mermaid
flowchart LR
  B[浏览器] -- HttpOnly 会话 cookie --> W[platform-admin<br/>Next.js BFF]
  W -- 授权码 + PKCE --> A
  W -- Bearer JWT --> R
  subgraph T[tenant-manager]
    A[authserver SAS<br/>登录页 · 令牌 · JWKS]
    R[资源服务器 /api/v1<br/>identity · role · tenant · membership]
  end
  T --> P[(PostgreSQL)]
```

## 登录与令牌流程

```mermaid
sequenceDiagram
  participant B as 浏览器
  participant W as platform-admin
  participant T as tenant-manager
  B->>W: 访问受保护页
  W-->>B: 302 授权 (PKCE)
  B->>T: 用户名或邮箱 + 密码
  T-->>B: 回跳 code
  B->>W: /auth/callback
  W->>T: code 换令牌
  T-->>W: access 5min + refresh
  W-->>B: Set-Cookie 会话 id
  B->>W: 业务请求
  W->>T: Bearer 调 /api/v1
```

## 后端包 `tech.toolkit.controlplane.tenantmanager`

| 包 | 职责 |
|---|---|
| `identity` | User、CRUD、重置密码、BCrypt、用户名或邮箱查找 |
| `authserver` | SAS 过滤链、登录页、客户端注册、持久化 JWK、令牌 claim `platform_roles`、失败锁定 |
| `role` | `PlatformRole`、`Permission`、映射、最后管理员保护 |
| `tenant` | 租户目录 |
| `membership` | 成员添加/移除、反查 |
| `config` / `audit` | 资源服务器链、`@PreAuthorize`、`problem+json`、审计 |

依赖方向（ArchUnit 守护）：`config` → 各领域包；领域包之间只经 service 接口；`authserver` 只依赖 `identity`；无字段注入、无标准流。

## 前端结构 `control-plane/platform-admin`

沿用 `platform/platform-web` 的模式（复用模式，不跨项目 import）：`app/login`、`app/auth/{login,callback,logout}`、`app/(shell)/{users,tenants,tenants/[id]}`、`lib/session`、`lib/oidc`、`lib/service-client`（类型由契约生成）、`lib/security/same-origin`、`lib/audit`；服务端模块 `import "server-only"`。

## 环境变量（只放占位）

| 变量 | 含义 |
|---|---|
| `TENANT_MANAGER_ISSUER_URI` | 对外 issuer |
| `TENANT_MANAGER_DB_URL` / `_USER` / `_PASSWORD` | Postgres |
| `TENANT_MANAGER_JWK_PRIVATE_PEM` / `_PUBLIC_PEM` | 持久化签名密钥 |
| `TENANT_MANAGER_CLIENT_SECRET` | platform-admin 的 client secret |
| `TENANT_MANAGER_ALLOWED_REDIRECT_URIS` / `_POST_LOGOUT_REDIRECT_URIS` | 回跳白名单 |
| `TENANT_MANAGER_BOOTSTRAP_ADMIN_USERNAME` / `_EMAIL` / `_PASSWORD` | 首个管理员，仅库内无用户时使用 |
| platform-admin：`PLATFORM_ADMIN_BASE_URL`、`TENANT_MANAGER_URL`、`TENANT_MANAGER_ISSUER_URI`、`TENANT_MANAGER_CLIENT_ID`、`TENANT_MANAGER_CLIENT_SECRET` | BFF 配置 |

## Constitution Check（根 AGENTS.md）

| 门禁 | 评估 |
|---|---|
| 规格先于实现 | 本目录先行，用户确认后再实现 |
| 测试先行 | tasks.md 每阶段先列失败测试 |
| 契约优先 | OpenAPI 先于实现；MSW 与 MockMvc 按契约校验 |
| 安全与秘密 | 密钥、client secret、引导密码仅环境变量；日志卫生测试 |
| 覆盖率 ≥ 90% | JaCoCo / Jest 门禁 |
| 子项目 AGENTS.md / CLAUDE.md | 两个子项目各建一份 |
| YAGNI | 无租户角色、无自定义角色、会话单实例 |

## 已知限制

- platform-admin 会话在内存、单实例；重启需重新登录。
- 角色变更最迟在访问令牌（5 分钟）过期后体现在令牌 claim；API 判定权限时以库为准，不依赖 claim。
- 本期令牌仅供 platform-admin 使用；`aud` 校验为 `tenant-manager-api`，网关与应用面接入另期。
