# AGENTS — tenant-manager

控制面「领域服务层」的**身份 + 租户目录**服务：自带账号与密码（BCrypt）、**Spring Authorization Server 做 OIDC Provider**、平台角色、租户目录与成员关系。与 `platform/`（Keycloak 体系）并存、互不影响；注意与 Keycloak 体系相反，**本服务保存密码哈希**。**先读仓库根目录 [`AGENTS.md`](../../AGENTS.md)**（测试先行、覆盖率、最小改动），再读本文件。规格在 [`specs/004-tenant-manager/`](../../specs/004-tenant-manager/)：`spec.md`、`plan.md`、`research.md`、`data-model.md`、`contracts/tenant-manager-api.yaml`、`tasks.md`。

## 技术栈与目录

Java 21、Spring Boot 4.1、Spring Security 7（Authorization Server + resource server）、JPA + Flyway、PostgreSQL、Testcontainers、ArchUnit、JaCoCo、Spotless（google-java-format）。

```text
control-plane/tenant-manager/
├── pom.xml  Dockerfile  docker-compose.yml  .env.example
└── src/main/java/tech/toolkit/controlplane/tenantmanager/
    ├── identity/    # User、UserService（BCrypt、用户名/邮箱大小写不敏感全局唯一、失败锁定计数）；不依赖其他业务包
    ├── authserver/  # SAS：登录页、platform-admin 客户端（授权码 + PKCE）、持久化 RSA JWK、令牌 claim、授权撤销监听；经 UserClaimsSource 端口取角色
    ├── role/        # PlatformRole / Permission 映射、RoleService（最后一个 ADMIN 保护，advisory lock）、首个管理员引导
    ├── tenant/      # 租户目录（slug 唯一且不可改，软停用）
    ├── membership/  # 用户-租户成员关系（无租户角色），反查用户所属租户
    ├── audit/       # AuditLog：只记 actor / action / 对象 id
    ├── api/         # /api/v1 控制器、DTO、problem+json
    ├── config/      # 安全过滤链（授权服务器链、/api 资源服务器链、默认链）、权限以数据库为准的认证转换器
    └── common/      # 异常、Like、Paging
```

设计要点：

- 访问令牌 5 分钟；refresh token 与授权存 Postgres。停用用户、重置密码、移除角色会删除该用户全部授权；API 每次请求从库里确认用户 ACTIVE 并取当前角色，**不信任令牌里的 `platform_roles`**。
- 授权服务器链上的 `ActiveUserSessionFilter`：登录会话里的用户若已被停用/删除，会话被作废，请求回到登录页（否则被停用的用户能凭残留的 SSO 会话静默拿到新授权码）。
- 登录接受用户名或邮箱，失败一律同一响应；连续失败超阈值锁定（默认 5 次 / 15 分钟）。
- 至少保留一个启用的 PLATFORM_ADMIN（事务级 advisory lock，含并发测试）。
- 日志：绝不记密码、哈希、令牌、client secret、密钥。**生产不要为 `org.springframework.security` 开 DEBUG/TRACE**（框架会在其中打印一次性授权码与 session id）。
- ArchUnit 守护包分层（identity 在最底、authserver 不认识 role/tenant、无循环）、禁字段注入与标准流。
- `contracts/tenant-manager-api.yaml` 是契约，`ContractConformanceTest` 双向对照路由与字段。

## 命令

```bash
cd control-plane/tenant-manager
mvn spotless:apply   # 格式化
mvn test             # 单元 + 集成（Testcontainers，需要 Docker）
mvn verify           # 测试 + 覆盖率门禁（行覆盖率 ≥ 90%）+ spotless:check
docker compose up -d # 本地 Postgres（端口默认 5433，读取 .env）
```

本地启动需要环境变量（见 `.env.example`，缺必填项启动失败）；真实值只由部署环境注入，不入库。首个管理员通过 `TENANT_MANAGER_BOOTSTRAP_ADMIN_USERNAME/EMAIL/PASSWORD` 创建，仅当用户表为空，三项须同时提供。

## Docker

`Dockerfile`（多阶段，非 root，健康检查）与 `.dockerignore` 在本目录。镜像构建只打包，测试与门禁由 CI 的 `mvn verify` 执行。

```bash
cd control-plane/tenant-manager
docker build -t tenant-manager .
```
