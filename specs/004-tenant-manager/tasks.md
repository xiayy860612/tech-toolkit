# Tasks: tenant-manager

**规则**：每个阶段先写失败的测试（T-红），再实现（T-绿）；`[P]` 表示可与同阶段其他 `[P]` 任务并行。门禁：后端 `mvn verify`、前端 lint/typecheck/test/build，行覆盖率 ≥ 90%。

```mermaid
flowchart LR
  P0[P0 脚手架] --> P1[P1 identity] --> P2[P2 authserver] --> P3[P3 role+授权] --> P4[P4 tenant+membership] --> P5[P5 横切验证]
  P5 --> P6[P6 platform-admin] --> P7[P7 归档]
```

## P0 后端脚手架 `control-plane/tenant-manager`

- [x] T001 pom（Boot 4.1、SAS、JPA、Flyway、Postgres、Testcontainers、ArchUnit、JaCoCo ≥ 90%、Spotless）、`Application`
- [x] T002 `AGENTS.md`、`CLAUDE.md`（内容 `@AGENTS.md`）、`.env.example`（仅占位）、`Dockerfile`、`.dockerignore`
- [x] T003 本地 `docker-compose.yml`（Postgres）、`application.yml`（环境变量缺失即启动失败）
- [x] T004 核对 Boot 4.1 下 SAS 的 starter 与包名，结论记入 `research.md` R1

## P1 identity（US2 的基础）

- [x] T010 红：`UserServiceTest` 用户名/邮箱大小写冲突 409、用户名含 `@` 拒绝、按用户名或邮箱查找
- [x] T011 红：`PasswordHashingTest` BCrypt、密码长度 ≥ 12、密码不出现在 `toString`/日志
- [x] T012 Flyway `V1__identity.sql`（users 含 `*_key` 唯一索引）
- [x] T013 绿：`User`、`UserRepository`、`UserService`、`PasswordEncoder` 配置
- [x] T014 红→绿：引导管理员（无用户时创建一次，已有用户不创建）

## P2 authserver（US1）

- [x] T020 红：授权码 + PKCE 全流程（MockMvc/集成），错误密码与未知账号响应一致，DISABLED 用户拒绝
- [x] T021 红：连续失败锁定与到期解锁（`MutableClock`）
- [x] T022 红：令牌含 `platform_roles`、`aud=tenant-manager-api`、5 分钟有效；JWKS 与持久化 PEM 重启后稳定
- [x] T023 Flyway `V2__authserver.sql`（SAS 三张表）
- [x] T024 绿：SAS 过滤链、登录页、`JdbcRegisteredClientRepository` 幂等注册 `platform-admin`、`JdbcOAuth2AuthorizationService`、`JWKSource`、令牌定制
- [x] T025 红→绿：RP-Initiated Logout 与回跳白名单精确匹配

## P3 role 与授权（US2 角色、FR-040）

- [x] T030 红：`PermissionMappingTest` 三种角色 × 六个权限的矩阵
- [x] T031 红：资源服务器 401/403 为 `problem+json`、校验 `iss`/`exp`/`aud`；权限以库为准（停用用户即刻 401/403，不依赖 claim）
- [x] T032 红：最后一个 `PLATFORM_ADMIN` 不可移除/停用（409），含并发场景
- [x] T033 红：停用、重置密码、移除角色后其 OAuth2 授权被删除
- [x] T034 Flyway `V3__roles.sql`；绿：`role` 包、`@PreAuthorize`、`/me`、`/users` 全部接口

## P4 tenant 与 membership（US3、US4）

- [x] T040 红：租户 CRUD、slug 唯一与不可改、启停、分页过滤
- [x] T041 红：成员添加/移除、重复 409、DISABLED 用户与 SUSPENDED 租户不可新增、反查用户所属租户
- [x] T042 Flyway `V4__tenants.sql`；绿：`tenant`、`membership` 包与接口
- [x] T043 红→绿：OPERATOR 可写租户与成员、AUDITOR 只读的接口级矩阵测试

## P5 横切验证

- [x] T050 [P] 契约一致性测试：按 `contracts/tenant-manager-api.yaml` 校验所有响应
- [x] T051 [P] ArchUnit：包依赖方向、无字段注入、无标准流
- [x] T052 [P] `LogHygieneTest`：TRACE 级别断言无密码、令牌、会话 id
- [x] T053 审计事件：登录成功/失败、用户/角色/租户/成员变更，只记 id
- [x] T054 `mvn verify` 通过（覆盖率 ≥ 90%）

## P6 前端 `control-plane/platform-admin`

- [x] T060 脚手架：Next.js 15、Tailwind 4、Jest/RTL/MSW、Playwright、ESLint；`AGENTS.md`、`CLAUDE.md`、`.env.example`、`Dockerfile`；先读 `platform/platform-web/AGENTS.md`，复用模式不跨项目 import
- [x] T061 `lib/service-client`：由契约生成类型；Bearer 调用、401 续期、错误映射
- [x] T062 登录/退出：红 `oidc-login`、`oidc-callback`、`logout`、会话过期单测 → 绿；`(shell)` 守卫、同源与自定义头校验
- [x] T063 `/users`：红（列表、创建、停用、重置密码、角色分配、按权限显示）→ 绿
- [x] T064 `/tenants`、`/tenants/[id]`：红（目录、创建、编辑、停用、成员添加/移除）→ 绿
- [x] T065 [P] axe 无障碍、`log-hygiene`、`security:check`（浏览器包无机密）
- [x] T066 Playwright e2e：引导管理员登录 → 建用户赋角色 → 建租户 → 加成员；OPERATOR/AUDITOR 越权与界面入口
- [x] T067 前端门禁通过（lint、typecheck、test ≥ 90%、build）

## P7 归档

- [x] T070 `docs/achieve-specs/tenant-manager.md`、`docs/system-design/tenant-manager.md`；注明与 Keycloak 体系的"密码归属"差异
- [ ] T071 更新根 `AGENTS.md` 的文档索引；在 `specs/004-tenant-manager/diagrams/` 用 draw.io 导出 `*.drawio.png`（架构、领域模型、登录流程）
