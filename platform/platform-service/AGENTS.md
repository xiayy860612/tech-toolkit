# AGENTS — platform-service

Platform 管理后台的业务服务，**OIDC 机密客户端 + 令牌会话服务 + 业务接口**（client secret 与令牌都只在本服务，web 只持不透明会话 id，2026-12-01 起，见 specs R10、R11）。**内存会话，单实例**。**先读仓库根目录 [`AGENTS.md`](../../AGENTS.md)**（测试先行、覆盖率、最小改动），再读本文件。规格在 [`specs/002-platform-oidc-login/`](../../specs/002-platform-oidc-login/)：`spec.md`、`plan.md`、`research.md`（R1/R3/R5/R7/R8/R9）、`data-model.md`、`contracts/platform-service-api.yaml`、`tasks.md`。

## 技术栈与目录

Java 21、Spring Boot 4.1（Spring Security 7 `oauth2-resource-server`）、Maven 单模块、Actuator、ArchUnit、JaCoCo、Spotless（google-java-format）。

```text
platform/platform-service/
├── pom.xml
├── .env.example
└── src/
    ├── main/java/tech/toolkit/platform/
    │   ├── PlatformServiceApplication.java
    │   ├── config/   # PlatformProperties、SecurityConfig（资源服务器、401 problem+json）、PlatformJwtValidators（iss / exp,nbf / azp）、LazyJwtDecoder
    │   ├── session/  # 内存会话：Session、SessionStore（接口，内存实现）、SessionService（空闲/绝对超时、自动续期且同一会话只有一次续期）、SessionAuthenticationFilter（`Authorization: Session <id>`）
    │   ├── oidc/     # 匿名 /api/v1/oidc/{login,session}、带会话的 /api/v1/oidc/logout：OidcController、OidcClientService、AttemptSealer（AES-GCM 加密 attempt）、HttpIdpClient（discovery/token/id_token 校验）
    │   ├── user/     # GET /api/v1/me：MeController、MeResponse（displayName、initial 规则）
    │   └── audit/    # TokenRejectedListener、TokenRejectionReason（拒绝原因枚举，只记原因不记令牌）
    ├── main/resources/application.yml
    └── test/java/tech/toolkit/platform/   # support/TestTokens（本地 RSA 密钥签发令牌）、各包测试、architecture/ArchitectureTest
```

设计要点：

- 业务接口只接受 `Authorization: Session <id>`：service 查出会话中的 Keycloak 访问令牌（必要时先续期），再用生产校验器校验后取用户信息；Bearer 不再被接受。没有登录页、cookie、CSRF（浏览器不直接访问本服务，CSRF 因此有意关闭）。
- 会话：id 为 256 位随机、每次登录新建；空闲 30 分钟、绝对 8 小时（`PLATFORM_SESSION_IDLE`/`PLATFORM_SESSION_ABSOLUTE`）；访问令牌剩余不足 30 秒即续期，续期被拒销毁会话（401），Keycloak 暂不可达保留会话（令牌未过期仍可用，否则 502）。重启丢会话，用户需重新登录。
- 访问令牌校验：签名（issuer 的 JWKS，首次使用时才发现，启动不依赖 Keycloak 可达）、`iss` = 配置值、`exp`/`nbf`（30 秒时钟偏差）、`azp` = 配置值。
- 401 为 RFC 9457 `application/problem+json`，带 `WWW-Authenticate: Session`，不含令牌与内部细节。
- 拒绝时只记日志原因 `expired` / `bad_issuer` / `bad_azp` / `bad_signature` / `missing` / `session`（畸形令牌归入 `bad_signature`；`session` 指会话不存在、过期或已销毁），绝不记令牌或会话 id。
- `/actuator/health` 免令牌，只暴露 health 且只含状态；其他 actuator 端点不暴露。
- 构造器注入，禁字段注入与标准流（ArchUnit 守护）。

## 命令

```bash
cd platform/platform-service
mvn spotless:apply     # 格式化（google-java-format）
mvn test               # 单元 + 切片 / 上下文测试（不连真实 Keycloak）
mvn verify             # 测试 + 覆盖率门禁（行覆盖率 ≥ 90%）+ 格式检查（spotless:check）
PLATFORM_OIDC_ISSUER_URI=... PLATFORM_OIDC_AUTHORIZED_PARTY=... PLATFORM_OIDC_CLIENT_SECRET=... PLATFORM_OIDC_ALLOWED_REDIRECT_URIS=... PLATFORM_OIDC_ALLOWED_POST_LOGOUT_REDIRECT_URIS=... mvn spring-boot:run   # 本地启动，默认端口 8080；可选再设 PLATFORM_SESSION_IDLE / PLATFORM_SESSION_ABSOLUTE
```

## Docker

本服务以容器运行。`Dockerfile`（多阶段：Maven 打包 → `eclipse-temurin:21-jre-alpine`，非 root 用户，带健康检查）与 `.dockerignore`（排除 `target/`、`.env*`、密钥文件）在本目录。镜像构建只打包，不跑测试；测试、覆盖率与格式门禁仍由 `mvn verify` 在 CI 里执行。

```bash
cd platform/platform-service
docker build -t platform-service .
docker run --rm -p 8080:8080 \
  -e PLATFORM_OIDC_ISSUER_URI=https://oidc.s2u2m.com/realms/s2u2m \
  -e PLATFORM_OIDC_AUTHORIZED_PARTY=s2u2m-platform \
  -e PLATFORM_OIDC_CLIENT_SECRET="$PLATFORM_OIDC_CLIENT_SECRET" \
  -e PLATFORM_OIDC_ALLOWED_REDIRECT_URIS=https://platform.example.com/auth/callback \
  -e PLATFORM_OIDC_ALLOWED_POST_LOGOUT_REDIRECT_URIS=https://platform.example.com/ \
  platform-service
```

- 五个 `PLATFORM_OIDC_*` 环境变量必填，缺失则容器启动失败（健康检查随之不通过）。
- 只在内网被 platform-web 访问；不要把 8080 暴露到公网。
- 镜像里没有任何秘密；client secret 由部署环境注入，不得写入镜像或仓库。

## 测试与覆盖率

- 先写失败的测试，再实现（red → green → refactor）。
- 令牌测试用本地生成的 RSA 密钥签发，并以 `NimbusJwtDecoder.withPublicKey` 代替远程 JWKS（`support/TestJwtConfig`），但沿用生产的 `PlatformJwtValidators`；通过 `support/TestSessions` 把令牌放进会话再调用，覆盖合法、过期、未生效、错误 `iss`、错误/缺失 `azp`、签名错误、畸形、缺失会话头、未知会话、Bearer 等其他 scheme；`session/` 包测试用 `MutableClock` 覆盖超时与续期（含并发续期只发生一次）。
- 覆盖率口径：**行覆盖率**，JaCoCo，BUNDLE ≥ 90%（`mvn verify` 校验；CI 同）。
- 经认可的排除路径：仅 `**/PlatformServiceApplication.class`（进程入口）。其余排除须在 PR 说明理由。
- 与真实 Keycloak 的联调由 platform-web 的 E2E 覆盖（见 tasks.md T032），不在本模块。

## 环境变量

见 [`.env.example`](.env.example)（只放占位值）：

| 变量 | 含义 | 生产值示例 |
|---|---|---|
| `PLATFORM_OIDC_ISSUER_URI` | 唯一接受的 `iss`，同时用于发现 JWKS | `https://oidc.s2u2m.com/realms/s2u2m` |
| `PLATFORM_OIDC_AUTHORIZED_PARTY` | 唯一接受的 `azp`，同时是本服务使用的 OIDC client id | `s2u2m-platform` |
| `PLATFORM_OIDC_CLIENT_SECRET` | OIDC 客户端密钥（只在本服务，不入库、不进日志） | 部署环境注入 |
| `PLATFORM_OIDC_ALLOWED_REDIRECT_URIS` | 登录回跳地址白名单（逗号分隔，精确匹配） | `https://platform.example.com/auth/callback` |
| `PLATFORM_OIDC_ALLOWED_POST_LOGOUT_REDIRECT_URIS` | 退出后回跳白名单（逗号分隔，精确匹配） | `https://platform.example.com/` |
| `PLATFORM_SESSION_IDLE`（可选） | 会话空闲超时，默认 `30m` | `30m` |
| `PLATFORM_SESSION_ABSOLUTE`（可选） | 会话绝对时长，默认 `8h` | `8h` |

任一缺失或为空，服务启动失败。不得把真实值、令牌写入仓库或日志。

## 已知限制

- **`azp` 不是 `aud`**：`azp` 只能证明令牌由 Platform 客户端申请，**不是**受众（`aud`）校验；将来多个客户端调用本服务时，应在 Keycloak 加 audience mapper 并改校验 `aud`（research R7）。
- **无授权/角色检查**：该 realm（`s2u2m`）的任何用户只要通过 Platform 客户端登录就能通过校验；暂无角色检查（以后可在令牌 claim 上做授权）。
- **会话结束的发现延迟**：本服务无状态，只看令牌签名与有效期。Keycloak 侧会话结束或用户被禁用后，已签发的访问令牌在过期前仍有效（延迟最长为访问令牌有效期，research R5）；及时发现会话结束由 platform-web 负责（刷新失败 / 401 后回到登录页）。
- **`LazyJwtDecoder`**：首次收到令牌时才向 issuer 发现 JWKS 并建 decoder，启动不依赖 Keycloak 可达；发现失败**不缓存**（异常向上抛出，下个请求重试），成功后复用；之后 JWKS 由 Spring 缓存并按需刷新。issuer 不可达时请求得到服务端错误而非通过。
- **会话在内存、单实例**：重启后所有用户需重新登录，不能多实例部署；需要时经 `SessionStore` 接口换 Redis/DB（令牌需加密存储）。
- **仅内网可达**，不被浏览器直接调用。会话 id 是 bearer 凭据，谁拿到谁就能冒充该用户；`/api/v1/oidc/login`、`/session` 匿名可调用（换会话需有效 attempt+code）。建议后续加 service-to-service 鉴权；将来外部服务直接调用的方案见 specs R11「后期扩展」。

## 日志卫生（SC-007、FR-021）

- 任何级别的日志都不得含令牌或 claim 值（邮箱、姓名、用户名）；`LogHygieneTest` 以 TRACE 级别遍历各类令牌场景并断言。
- `MeResponse.toString()` 有意脱敏：Spring MVC 在 TRACE 级别会打印响应体。
- 测试日志默认 WARN（`src/test/resources/logback-test.xml`），保留 `tech.toolkit.platform.audit` 的 WARN。
- JaCoCo 未覆盖的仅 `SecurityConfig` 中远程 JWKS 的 supplier lambda（需真实 issuer，由 platform-web E2E 覆盖）。
