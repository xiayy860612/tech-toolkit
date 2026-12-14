# tenant-manager：架构与实现

状态：与代码同步（2026-12-14）。需求与领域见 [`docs/achieve-specs/tenant-manager.md`](../achieve-specs/tenant-manager.md)；决策依据见 `specs/004-tenant-manager/research.md`（R1–R7）；契约见 `specs/004-tenant-manager/contracts/tenant-manager-api.yaml`。

## 总览

```text
浏览器 ──(同源，HttpOnly 会话 cookie)──▶ platform-admin（Next.js BFF，OIDC 机密客户端，令牌只在服务端）
                                              │  授权码 + PKCE；Authorization: Bearer <access token>
                                              ▼
                                        tenant-manager ─ Spring Authorization Server（OIDC Provider：登录页、/oauth2/*、JWKS、/connect/logout）
                                              │          └ 资源服务器 /api/v1（JWT 校验 + 以库为准的授权）
                                              ▼
                                         PostgreSQL（用户、角色、租户、成员、SAS 授权/客户端）
```

浏览器只访问 platform-admin；只有登录页（密码输入）由 tenant-manager 直接提供。

![架构](../../specs/004-tenant-manager/diagrams/architecture.drawio.png)

登录流程与领域模型见 [`login-flow`](../../specs/004-tenant-manager/diagrams/login-flow.drawio.png)、[`domain-model`](../../specs/004-tenant-manager/diagrams/domain-model.drawio.png)（draw.io 源已内嵌在 PNG 中，用 draw.io 直接打开即可编辑）。

## 后端结构

Java 21、Spring Boot 4.1、Spring Security 7、JPA + Flyway、PostgreSQL。

| 包 | 职责 |
|---|---|
| `identity` | `User`、`UserService`（BCrypt、唯一性用小写 `*_key` 列 + 唯一索引、失败计数、停用/重置密码时发布 `UserAccessRevoked`）。最底层，不依赖其他业务包 |
| `authserver` | SAS 配置：JDBC 客户端/授权/同意存储、持久化 JWK（`PemKeys`）、`ClientRegistrar` 启动时幂等注册 `platform-admin`、`AccessTokenCustomizer`（加 `aud` 与角色）、登录页、失败计数与授权撤销监听。经 `UserClaimsSource` 端口取角色，不认识 role |
| `role` | `PlatformRole`/`Permission`、`RoleService`、`RoleClaimsSource`、`BootstrapAdmin` |
| `tenant` | `Tenant`、`TenantService` |
| `membership` | `MembershipService`（JDBC，成员关系只是一条链接） |
| `audit` | `AuditLog`：只记 id |
| `api` | 控制器、DTO、`UserAdminService`（跨 identity 与 role 的用例）、`ApiExceptionHandler`（problem+json） |
| `config` | 三条过滤链、`PlatformAuthenticationConverter` |

ArchUnit 守护分层：无包循环；identity 不依赖上层；authserver 不依赖 role/tenant/membership/api/config；tenant 自包含；控制器只在 `api`；禁字段注入与标准流。

## 安全过滤链

| 顺序 | 匹配 | 要点 |
|---|---|---|
| 1 | SAS 端点（`/oauth2/*`、`/.well-known/*`、`/connect/logout` 等） | OIDC 开启；浏览器请求未登录时跳 `/login`；`ActiveUserSessionFilter` 作废已停用用户的残留登录会话 |
| 2 | `/api/**` | 无状态、仅 Bearer、CSRF 关闭（无 cookie）；401/403 为 problem+json；`@PreAuthorize("hasAuthority('<Permission>')")` |
| 3 | 其余 | 表单登录 `/login`（自绘页，带 CSRF 字段），放行 `/login`、`/error`、`/actuator/health` |

API 认证：`JwtDecoder` 校验签名、`exp`、`iss`、`aud=tenant-manager-api`；转换器按 `sub` 查库，用户不存在或非 `ACTIVE` → 401，权限由库里当前角色算出，**不读令牌 claim**。

## 关键流程

- **登录**：`/oauth2/authorize` → 未登录跳 `/login` → `TenantUserDetailsService`（principal 名 = 用户 id；停用/锁定映射为 disabled/locked）→ BCrypt 校验 → 授权码 → BFF 换令牌。失败与成功事件驱动 `LoginAttemptListener` 更新计数。
- **撤销**：`UserAccessRevoked` 事件在发布者的同一事务里由 `AccessRevocationListener` 执行 `delete from oauth2_authorization where principal_name = ?`，两者同提交或同回滚。
- **最后一个管理员**：`RoleService` 用事务级 advisory lock 串行化所有可能移除管理员的操作，再查"其他启用的管理员数"；停用走 `UserAdminService.setStatus` 的同一把锁。并发测试覆盖。
- **访问令牌 claim 里的 `ArrayList`**：SAS 的 JDBC 存储用带白名单的 Jackson 序列化 claim，不接受 `ImmutableCollections`，因此自定义 claim 用可变 `ArrayList`。

## 数据（Flyway）

| 迁移 | 内容 |
|---|---|
| `V1__identity.sql` | `users`（`username_key`/`email_key` 唯一索引、状态检查、失败计数、`locked_until`） |
| `V2__authserver.sql` | SAS 官方三张表（Postgres 适配：`text`/`timestamptz`），`principal_name` 索引 |
| `V3__roles.sql` | `platform_user_role(user_id, role)` |
| `V4__tenants.sql` | `tenants`（slug 唯一）、`tenant_memberships`（联合主键、用户索引） |

## 配置（环境变量，见 `.env.example`）

数据库连接、`TENANT_MANAGER_ISSUER_URI`、`TENANT_MANAGER_JWK_PRIVATE_PEM/PUBLIC_PEM`、`TENANT_MANAGER_CLIENT_ID/SECRET`、回跳与退出回跳白名单、可选首个管理员。必填项缺失或空白则启动失败；`toString` 与日志不含密钥。

## 测试与门禁

`mvn verify`：单元与集成（Testcontainers Postgres）、行覆盖率 ≥ 90%（JaCoCo）、Spotless。覆盖：完整授权码 + PKCE 流程、令牌与 JWKS、锁定与解锁（可拨动时钟）、撤销、权限矩阵、最后管理员（含并发）、契约双向一致、日志卫生、审计。
