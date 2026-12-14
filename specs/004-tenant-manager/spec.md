# Feature Specification: tenant-manager（用户身份、平台角色、租户目录与成员关系）

**Feature Branch**: `claude/tenant-manager-implementation-f87a26`（spec 目录 `004-tenant-manager`）
**Created**: 2026-12-14
**Status**: 已实现并归档（2026-12-14）；前端已对真实 tenant-manager + Postgres 联调通过（`npm run e2e:integration`；默认 `npm run e2e` 仍用假后端）
**依据**: 调研文档《主流 SaaS 平台架构设计调研》的「控制面分四层」——领域服务层的租户目录、身份；租户基础服务的授权（平台角色）。

## 范围

交付 `control-plane/` 下两个新子项目：

- **tenant-manager**（后端）：Spring Authorization Server（SAS）作 OIDC Provider + 资源服务器，提供用户、平台角色、租户目录、成员关系。
- **platform-admin**（前端）：Next.js BFF + 管理界面，作为 tenant-manager 的 OIDC 机密客户端。

与现有 `platform/`（platform-web、platform-service，Keycloak 登录）**并存、互不影响**。注意：现有文档规定 Platform 不保存密码；本体系相反，由 tenant-manager 自管密码，仅限 `control-plane/`。

## 统一语言

| 术语 | 含义 |
|---|---|
| 用户（User） | 可登录控制面的人；`username`、`email` 各自**全局唯一**（不区分大小写） |
| 平台角色（PlatformRole） | 内置固定角色，授予用户对平台级资源的权限；用户可持多个 |
| 租户（Tenant） | 被服务的客户组织；`slug` 全局唯一 |
| 成员关系（Membership） | "用户属于租户"，无租户内角色（本期不做） |
| 停用 | 软停用（状态变更），不物理删除 |

## 用户故事与验收

### US1 登录与退出（P1）
作为用户，用用户名**或**邮箱 + 密码登录 platform-admin。

- FR-001 登录页由 tenant-manager 提供，凭据只在 tenant-manager 输入；platform-admin 走授权码 + PKCE。
- FR-002 登录失败统一提示"用户名或密码错误"，不区分账号不存在与密码错误。
- FR-003 同一账号连续失败达阈值后临时锁定（阈值与窗口可配置，默认 5 次 / 15 分钟）。
- FR-004 `DISABLED` 用户不能登录。
- FR-005 退出同时结束 platform-admin 会话与 tenant-manager 授权（RP-Initiated Logout）。
- FR-006 会话空闲 30 分钟、绝对 8 小时过期，对齐现有约定；过期后回登录页并提示。

### US2 用户与平台角色管理（P1）
- FR-010 `PLATFORM_ADMIN` 可创建用户（username、email、displayName、初始密码）、更新资料、启用/停用、重置密码、分配平台角色。
- FR-011 用户名与邮箱创建、修改时校验全局唯一（不区分大小写），冲突返回 409。
- FR-012 密码以 BCrypt 哈希存储；不得出现在日志、响应、审计中。
- FR-013 **不得**移除或停用最后一个 `PLATFORM_ADMIN`（409）。
- FR-014 停用用户、重置密码、移除其角色时，立即撤销该用户全部 OAuth2 授权（refresh token 失效）。
- FR-015 无用户时，首次启动用环境变量创建首个 `PLATFORM_ADMIN`；已有用户则不再创建。

### US3 租户目录（P1）
- FR-020 `PLATFORM_ADMIN`、`PLATFORM_OPERATOR` 可创建、更新、启用/停用租户；`slug` 创建后不可改。
- FR-021 租户列表支持分页、按名称/slug/状态过滤。
- FR-022 所有已登录平台角色可只读查看租户目录。

### US4 成员关系（P1）
- FR-030 `PLATFORM_ADMIN`、`PLATFORM_OPERATOR` 可向租户添加/移除成员；`(租户, 用户)` 唯一，重复添加返回 409。
- FR-031 可按租户列成员、按用户反查所属租户。
- FR-032 `DISABLED` 用户与 `SUSPENDED` 租户的成员关系保留，但不能新增。

### 平台角色权限矩阵

| 角色 | 用户与角色 | 租户与成员 | 只读 |
|---|:-:|:-:|:-:|
| `PLATFORM_ADMIN` | 读写 | 读写 | ✅ |
| `PLATFORM_OPERATOR` | 只读 | 读写 | ✅ |
| `PLATFORM_AUDITOR` | 只读 | 只读 | ✅ |

- FR-040 无权限操作返回 403，未认证返回 401，均为 RFC 9457 `problem+json`，不含令牌与内部细节。
- FR-041 platform-admin 侧栏、按钮按权限显示；无权限页面显示 403 提示。

## 非功能

- NFR-001 令牌不进入浏览器；platform-admin 只持不透明会话 id（HttpOnly cookie）。
- NFR-002 访问令牌 5 分钟；授权与客户端注册存 Postgres；JWK 为持久化 RSA（PEM 来自环境变量），重启后令牌仍可验签。
- NFR-003 日志、审计不含密码、令牌、会话 id、邮箱明文；审计只记操作者 id、对象 id、事件。
- NFR-004 两个子项目行覆盖率 ≥ 90%，Spotless/ESLint、ArchUnit 等门禁见各自 AGENTS.md。

## 范围外

租户内角色 · SSO / SCIM / MFA · 自助注册 · 找回密码 · 自定义角色与权限 · 套餐/计量/开通编排 · 网关与应用面接入 · 与 Keycloak 联合或迁移 · 多实例会话共享（platform-admin 会话在内存、单实例）。

## 成功标准

- SC-001 引导管理员能登录并完成：建用户 → 赋角色 → 建租户 → 加成员。
- SC-002 OPERATOR / AUDITOR 越权请求全部 403；AUDITOR 界面无写入口。
- SC-003 大小写不同的重复用户名/邮箱被拒；错误密码与未知账号的响应一致。
- SC-004 停用用户后其 refresh 立即失败；重启服务后既有令牌仍可验签。
- SC-005 日志卫生测试在 TRACE 级别断言无密码与令牌。

## 图

整体架构、领域模型、登录流程见 [`plan.md`](plan.md)（Mermaid）。
