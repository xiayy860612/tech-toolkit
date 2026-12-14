# Research: tenant-manager 关键决策

## R1 用 Spring Authorization Server 做 OIDC Provider

- **决定**：tenant-manager 内置 SAS，既是授权服务器又是资源服务器。
- **理由**：调研文档的身份链路为"身份服务签发令牌、网关验签 JWKS"，SAS 让后续网关/应用面只需验签；标准授权码 + PKCE，与现有 platform-web 的 OIDC 经验一致。
- **备选**：自管不透明会话（更小，但以后接网关要重做）；继续用 Keycloak（用户明确要求自管用户名/邮箱 + 密码）。
- **代价**：要自管客户端注册、密钥、授权存储与登录页。
- **已核对（2026-12-14）**：Boot 4.1.3 / Security 7.1.3 下 SAS 并入 Spring Security，starter 为 `spring-boot-starter-security-oauth2-authorization-server`，DSL 为 `http.oauth2AuthorizationServer(...)`；SAS 的 JDBC 授权存储用带白名单的 Jackson，自定义 claim 须用可变 `ArrayList`；OIDC 退出端点 GET 的参数须在 query string 中。

## R2 令牌与撤销

- **决定**：访问令牌 5 分钟；refresh token 与授权存 Postgres（`JdbcOAuth2AuthorizationService`）；停用用户、重置密码、移除角色时按 principal 删除其全部授权。
- **理由**：JWT 无法即时撤销，缩短时效 + 撤销 refresh 把风险窗口压到 ≤ 5 分钟；API 判定权限时再读库确认 ACTIVE 与角色，使停用与降权**立即**在 API 生效。
- **备选**：不透明令牌 + introspection（每次请求回源，复杂度更高）。

## R3 密钥

- **决定**：RSA 私钥/公钥 PEM 来自环境变量，`kid` 取公钥指纹；不在启动时随机生成。
- **理由**：随机生成会使重启后全部令牌失效，且多实例不一致。
- **后期**：轮换时 JWKS 同时发布新旧公钥。

## R4 密码与登录安全

- **决定**：BCrypt（成本可配置，默认 10）；登录失败统一文案；按账号计数锁定（默认 5 次 / 15 分钟，`users.failed_attempts`、`locked_until`）；登录接口对账号不存在做等时哈希，减少枚举侧信道。
- **范围外**：MFA、找回密码、密码强度规则之外的策略（仅要求长度 ≥ 12）。

## R5 用户名与邮箱的唯一性

- **决定**：存规范化小写列 `username_key` / `email_key` 加唯一索引；登录时输入含 `@` 按邮箱查，否则按用户名查；用户名**不得含 `@`**，避免歧义。
- **理由**：不依赖 Postgres `citext` 扩展，测试库与生产一致。

## R6 前端形态

- **决定**：Next.js BFF，作为 OIDC 机密客户端，令牌只在服务端；会话 id 为 HttpOnly cookie，沿用 platform-web 的同源校验与自定义头。
- **理由**：与既有安全模型一致，无 CORS，令牌不入浏览器。
- **备选**：纯 SPA 直连（需浏览器存令牌与 CORS，否决）。

## R7 平台角色模型

- **决定**：三种内置角色、枚举到 `Permission` 的静态映射；不存权限表。
- **理由**：YAGNI；变更需发版，换来可测试、可审计的简单模型。需要自定义角色时再引入表，不影响对外契约。
