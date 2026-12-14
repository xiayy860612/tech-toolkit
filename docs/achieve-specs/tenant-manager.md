# tenant-manager：用户身份、平台角色、租户目录与成员关系（已落地的需求与领域）

状态：后端已实现并通过全部门禁（2026-12-14）；前端 platform-admin 已实现（见文末「前端」）。过程性文档与决策依据在 `specs/004-tenant-manager/`（spec、plan、research R1–R7、data-model、tasks、contracts）；架构与实现见 [`docs/system-design/tenant-manager.md`](../system-design/tenant-manager.md)。

## 它是什么

`control-plane/` 是控制面「领域服务层」的首批落地，对应调研文档中的**租户目录**与**身份**：

- **tenant-manager**（后端）：自带账号体系的 OIDC Provider（Spring Authorization Server）+ 业务 API，管理用户、平台角色、租户、成员关系。
- **platform-admin**（前端）：Next.js BFF + 管理界面，是 tenant-manager 的 OIDC 机密客户端。

与 `platform/`（Keycloak 登录）并存、互不影响。**与 `platform/` 的关键差异：tenant-manager 自己保存密码哈希（BCrypt）**；`platform/` 文档中"Platform 不保存密码"只适用于 `platform/`。

## 统一语言

| 术语 | 含义 |
|---|---|
| 用户（User） | 可登录控制面的人。`username`（3–64，`[A-Za-z0-9._-]`，不含 `@`）与 `email` 各自全局唯一、不区分大小写；状态 `ACTIVE` / `DISABLED`（软停用，不物理删除） |
| 登录名 | 登录时输入的用户名**或**邮箱（含 `@` 按邮箱查） |
| 平台角色（PlatformRole） | 内置固定角色，用户可持多个：`PLATFORM_ADMIN`、`PLATFORM_OPERATOR`、`PLATFORM_AUDITOR` |
| 权限（Permission） | `USER_READ`、`USER_WRITE`、`ROLE_ASSIGN`、`TENANT_READ`、`TENANT_WRITE`、`MEMBER_WRITE`；角色是权限的固定组合 |
| 租户（Tenant） | 被服务的客户组织。`slug`（`^[a-z0-9][a-z0-9-]{1,62}$`）全局唯一、创建后不可改；状态 `ACTIVE` / `SUSPENDED` |
| 成员关系（Membership） | "用户属于租户"，`(租户, 用户)` 唯一；**没有租户内角色**（本期不做） |

## 权限矩阵

| 角色 | 用户与角色 | 租户与成员 | 只读 |
|---|:-:|:-:|:-:|
| `PLATFORM_ADMIN` | ✅ | ✅ | ✅ |
| `PLATFORM_OPERATOR` | ❌（只读用户） | ✅ | ✅ |
| `PLATFORM_AUDITOR` | ❌ | ❌ | ✅ |

没有任何角色的用户可以登录并读取 `/me`，其他接口一律 403。

## 现在能做什么

- **登录**：用户名或邮箱 + 密码，授权码 + PKCE；登录页由 tenant-manager 渲染，凭据只在这里输入。失败统一提示"用户名或密码错误"（账号不存在、密码错误、已停用、已锁定响应一致）；连续失败 5 次锁定 15 分钟（可配置），成功登录清零。
- **用户**：创建（含初始密码与角色）、改资料、启用/停用、重置密码（12–72 字节）、整体设置平台角色、列表（关键词、状态、分页）。
- **租户**：创建、改名、启用/停用（`SUSPENDED`）、列表（名称/slug 关键词、状态、分页）。
- **成员**：添加、移除、按租户分页列成员、按用户反查所属租户。`DISABLED` 用户与 `SUSPENDED` 租户不能新增成员，已有成员关系保留。
- **撤销**：停用用户、重置密码、移除其任一角色，立即删除该用户全部 OAuth2 授权（refresh token 失效）；被停用用户在 tenant-manager 上残留的登录会话也会在下一次授权请求时被作废；API 每次请求从库中确认用户 `ACTIVE` 并取当前角色，因此停用或降权对已发出的访问令牌也即刻生效。
- **首个管理员**：用户表为空时，用环境变量创建一次；已有用户则不再创建。
- **审计**：每次写操作一行日志，只含操作人 id、动作、对象 id。

## 不变量

- 至少保留一个启用的 `PLATFORM_ADMIN`（移除其角色或停用都会得到 409；并发下同样成立）。
- 用户名、邮箱、slug 全局唯一；`(租户, 用户)` 成员关系唯一，重复添加 409。
- 密码只以 BCrypt 哈希存储，绝不出现在日志、响应、审计中。

## 令牌

| 项 | 值 |
|---|---|
| 访问令牌 | JWT，RS256，5 分钟；`sub` = 用户 id，`aud` = `tenant-manager-api`，附 `platform_roles`（仅供展示） |
| refresh token | 8 小时，轮换，存 Postgres；重启不失效 |
| 签名密钥 | 持久化 RSA（PEM 来自环境变量），kid 为公钥指纹，重启后仍可验签 |
| 客户端 | `platform-admin`：机密客户端，授权码 + PKCE（S256 必需），无授权确认页，回跳地址精确白名单 |

## 范围外

租户内角色、SSO / SCIM / MFA、自助注册、找回密码、自定义角色权限、套餐/计量/开通编排、网关与应用面接入、与 Keycloak 的联合或迁移。

## 已知限制

- 访问令牌在有效期内（≤ 5 分钟）仍是合法 JWT，但 API 以库为准，所以停用/降权即刻生效；授权服务器的 `userinfo` 等 SAS 自带端点不做这层复查。
- 锁定按账号计数，不按来源 IP；没有验证码与 MFA。
- 单实例 Postgres；密钥轮换需要手工更换 PEM 并重启（旧令牌随之失效）。
- 日志：生产不要为 `org.springframework.security` 开 DEBUG/TRACE（框架会打印一次性授权码与 session id）。

## 前端

platform-admin（Next.js 15 BFF，OIDC 机密客户端，手写授权码 + PKCE，基于 `jose` 验 id_token）：令牌与 client secret 只在服务端内存会话里，浏览器只持不透明 HttpOnly cookie（空闲 30 分钟、绝对 8 小时）。页面：`/login`、`/users`（搜索、状态过滤、创建、编辑、启停、重置密码、改角色）、`/users/[id]`（所属租户）、`/tenants`、`/tenants/[id]`（成员添加/移除）；按权限隐藏操作，服务端仍强制校验。详见 `control-plane/platform-admin/AGENTS.md`。

限制：会话在进程内存，需单实例，重启后需重新登录；端点路径按 SAS 默认写死；e2e 使用假 tenant-manager；2026-12-14 已手工对真实 tenant-manager + Postgres 联调通过（登录、业务流程、权限、退出、令牌续期），自动化联调用例已建（`control-plane/platform-admin` 下 `npm run e2e:integration`，本地手动运行，未接入 CI）；窄屏未适配。
