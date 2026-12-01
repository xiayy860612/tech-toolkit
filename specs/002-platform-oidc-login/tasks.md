---

description: "平台管理后台（Platform）登录与退出——任务清单"
---

# Tasks: 平台管理后台（Platform）登录与退出

**Input**: Design documents from `/specs/002-platform-oidc-login/`

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/（`platform-web-bff.yaml`、`platform-service-api.yaml`）、quickstart.md

**Tests**: **必须**。根 `AGENTS.md`「测试先行」：每个用户故事阶段先写会失败的测试（red），再实现（green），再重构。行覆盖率两个子项目均 ≥ 90%。

**Organization**: 按用户故事分组，每个故事可独立实现与验证。

## Format: `[ID] [P?] [Story] Description`

- **[P]**：可并行（不同文件、无未完成依赖）
- **[Story]**：所属用户故事（US1–US4）
- 路径相对仓库根目录；`W` = `platform/platform-web`，`S` = `platform/platform-service`

## Path Conventions

- platform-web（Next.js）：`W/src/app`、`W/src/components`、`W/src/lib`（服务端模块 `import "server-only"`）、`W/tests/{unit,contract,support}`、`W/e2e`
- platform-service（Spring Boot）：`S/src/main/java/tech/toolkit/platform/{config,user,audit}`、`S/src/test/java/tech/toolkit/platform/`

---

## Phase 1: Setup（共享基础设施）

**Purpose**: 两个子项目的骨架、门禁与文档

- [X] T001 创建目录 `platform/platform-service/` 与 `platform/platform-web/`；在 `platform/platform-service/pom.xml` 配置 Java 21、Spring Boot 4.1、`oauth2-resource-server`、Web MVC、Actuator、`spring-security-test`、ArchUnit、JaCoCo（BUNDLE 行覆盖率 ≥ 90%，排除仅 `**/PlatformServiceApplication.class`）、Spotless（google-java-format）
- [X] T002 [P] 编写 `platform/platform-service/AGENTS.md`、`platform/platform-service/CLAUDE.md`（内容 `@AGENTS.md`）、`platform/platform-service/.env.example`（占位值：`PLATFORM_OIDC_ISSUER_URI`、`PLATFORM_OIDC_AUTHORIZED_PARTY`）；AGENTS.md 含技术栈与目录、dev/lint/test/build 命令、覆盖率口径与排除路径、环境变量
- [X] T003 [P] 初始化 `platform/platform-web/`：`package.json`（Next.js 15、React 19、Tailwind CSS 4、shadcn/ui、lucide-react、`openid-client`、zod、`server-only`；脚本 `dev/lint/typecheck/test/test:cov/build/e2e`）、`tsconfig.json`、`next.config.ts`、ESLint、Jest（`coverageThreshold` 行覆盖率 90%，排除 `src/components/ui/**`、`**/*.generated.ts`、`**/*.d.ts`）、Playwright 配置
- [X] T004 [P] 编写 `platform/platform-web/AGENTS.md`、`platform/platform-web/CLAUDE.md`（内容 `@AGENTS.md`）、`platform/platform-web/.env.example`（占位值：`PLATFORM_OIDC_ISSUER_URI`、`PLATFORM_OIDC_CLIENT_ID`、`PLATFORM_OIDC_CLIENT_SECRET`、`PLATFORM_BASE_URL`、`PLATFORM_SERVICE_URL`、`PLATFORM_SESSION_IDLE`、`PLATFORM_SESSION_ABSOLUTE`）；AGENTS.md 含"后期窄屏适配指南"小节占位
- [X] T005 [P] 在 `platform/platform-web/package.json` 增加 `gen:api` 脚本，用 `openapi-typescript` 由 `specs/002-platform-oidc-login/contracts/platform-service-api.yaml` 生成 `platform/platform-web/src/lib/service-client/types.generated.ts`
- [X] T006 [P] 在 `.gitignore`（仓库根）确认忽略 `platform/**/node_modules`、`platform/**/.next`、`platform/**/target`、`platform/**/.env`（不提交秘密与构建产物）
- [X] T007 运维确认（人工，无代码）：在 Keycloak `s2u2m-platform` 登记 Valid redirect URIs `http://localhost:3000/auth/callback`、Valid post logout redirect URIs `http://localhost:3000/`；取 Client secret 放本地环境变量；把结果记入 `specs/002-platform-oidc-login/quickstart.md` 的前置条件（Client authentication 与 PKCE S256 已于 2026-11-29 完成）

---

## Phase 2: Foundational（阻塞性前置）

**Purpose**: 所有用户故事共用的配置、日志、会话存储接口、returnTo 校验、测试支撑

**⚠️ CRITICAL**: 本阶段完成前不得开始任何用户故事

### Tests（先写，确认失败）

- [X] T008 [P] `W/tests/unit/config.test.ts`：缺少 `PLATFORM_OIDC_CLIENT_SECRET` 时启动即抛错；时长配置 `30m`/`8h` 解析；非法值被拒绝
- [X] T009 [P] `W/tests/unit/audit.test.ts`：审计日志只含 `event`、`sub`、`reason`、`ts`、`requestId`；传入含密码、令牌、授权码、`state`/`nonce` 的字段时被剔除（SC-007、FR-021）
- [X] T010 [P] `W/tests/unit/return-to.test.ts`：returnTo 只接受以单个 `/` 开头的站内相对路径；`//evil.example`、`https://x`、`/\evil`、空串、非字符串一律回落 `/`
- [X] T011 [P] `W/tests/unit/session-store.test.ts`：存储接口的创建/读取/销毁；会话 id ≥ 128 位随机；每次登录新建 id（防会话固定）
- [X] T012 [P] `S/src/test/java/tech/toolkit/platform/config/PlatformPropertiesTest.java`：缺 issuer 或 authorized-party 时启动失败
- [X] T013 [P] `S/src/test/java/tech/toolkit/platform/architecture/ArchitectureTest.java`：包无环、禁用字段注入与标准流

### Implementation

- [X] T014 [P] `W/src/lib/config.ts`（`server-only`，zod 校验环境变量，缺 secret 即失败）
- [X] T015 [P] `W/src/lib/audit/index.ts`（结构化日志 + 敏感字段剔除；事件 `login_success`、`login_failure`、`logout`、`session_expired`）
- [X] T016 [P] `W/src/lib/security/return-to.ts`
- [X] T017 [P] `W/src/lib/session/store.ts`（窄接口 `SessionStore`）与 `W/src/lib/session/memory-store.ts`（进程内存实现，R4）
- [X] T018 [P] `S/src/main/java/tech/toolkit/platform/config/PlatformProperties.java` 与 `S/src/main/resources/application.yml`（issuer、authorized-party 来自配置；Actuator 只暴露 health 且只含状态）
- [X] T019 [P] `W/tests/support/msw/`：Keycloak 桩（discovery、token、jwks、end_session）与 platform-service 桩，响应按 contracts 校验
- [ ] T020 [P] `W/e2e/support/keycloak/`：Keycloak 容器编排（docker compose）与 `realm-export.json`（master 风格测试 realm、客户端 `s2u2m-platform`、测试用户），供 E2E 使用
- [X] T021 [P] `W/src/styles/tokens.css` 与 `W/src/app/globals.css`：设计令牌（颜色、间距、字体，取自设计稿 https://claude.ai/artifact/NnCMpHLGiYspKbWuwKeSBo）；布局基类用 flex/grid 与 `min-width: 0`，不写死整页宽度（FR-016）
- [X] T022 初始化 shadcn/ui 组件到 `W/src/components/ui/`（Button、Dialog、DropdownMenu、Card、Table，覆盖率排除）

**Checkpoint**: 配置、日志、returnTo、会话存储、测试支撑就绪，用户故事可开始

---

## Phase 3: User Story 1 - 管理员通过 Keycloak 登录并进入首页 (Priority: P1) 🎯 MVP

**Goal**: 未登录访问被引导到 Keycloak；登录成功回到首页并显示用户名；刷新/新标签无需再登录；失败、取消、过期有友好提示。platform-service 校验令牌并返回当前用户。

**Independent Test**: 用 Keycloak 测试账号访问 `http://localhost:3000/`，登录后落在首页并显示姓名（[quickstart.md](quickstart.md) 场景 1–5、9、10）。

### Tests for User Story 1（先写，确认失败）⚠️

- [X] T023 [P] [US1] `S/src/test/java/tech/toolkit/platform/config/TokenValidationTest.java`：合法令牌 200；过期、错误 `iss`、错误 `azp`、签名错误、缺失令牌均 401 且带 `WWW-Authenticate: Bearer`（本地 JWKS 签发测试令牌；FR-006、FR-009）
- [X] T024 [P] [US1] `S/src/test/java/tech/toolkit/platform/user/MeControllerTest.java`：契约 `GET /api/v1/me` 返回 `sub`、`username`、`displayName`（`name` 非空用 `name`，否则 `username`；**不得为空**）、`email`（可空）、`initial`（`displayName` 首字符，**长度 1–4**）；名字缺失时兜底为用户名
- [X] T025 [P] [US1] `S/src/test/java/tech/toolkit/platform/audit/TokenRejectedLoggingTest.java`：拒绝时只记录原因枚举（`expired`/`bad_issuer`/`bad_azp`/`bad_signature`/`missing`），日志不含令牌原文
- [X] T026 [P] [US1] `W/tests/unit/oidc-login.test.ts`：`/auth/login` 生成 `state`、`nonce`、PKCE `code_challenge`（S256）、写 LoginAttempt cookie（HttpOnly、≤10 分钟），returnTo 经校验后保存
- [X] T027 [P] [US1] `W/tests/unit/oidc-callback.test.ts`：成功→新建会话并 302 到 returnTo（缺省 `/`）、旧会话 cookie 作废；`state` 缺失/不匹配或超过 10 分钟→`/login?error=request_expired`；`error=access_denied`→`cancelled`；Keycloak 不可达→`idp_unavailable`；其他→`failed`；`nonce` 不符被拒（FR-004）；两个标签页并发登录：后发起者成功、先发起者回跳得 `request_expired` 且可重试；成功后的会话 cookie 带 `HttpOnly`、`SameSite=Lax`，HTTPS 部署下带 `Secure`（FR-011）
- [X] T028 [P] [US1] `W/tests/unit/service-client.test.ts`：携带 `Authorization: Bearer <会话访问令牌>` 调用 platform-service；401→视为需重新登录；网络错误/5xx→`service_unavailable`；响应按契约校验
- [X] T029 [P] [US1] `W/tests/unit/protected-access.test.ts`：未登录访问任何受保护页面→302 `/auth/login?returnTo=<原路径>`；`/api/me` 未登录→401 problem+json（`unauthenticated`）
- [X] T030 [P] [US1] `W/tests/unit/api-me.test.ts`：`/api/me` 代理 service 并返回契约字段，不泄露令牌
- [X] T031 [P] [US1] 组件测试 `W/src/components/shell/__tests__/topbar.test.tsx`、`W/src/app/login/__tests__/login-page.test.tsx`、`W/src/components/home/__tests__/home.test.tsx`：顶栏显示 `displayName` 与头像首字；缺名字时用用户名且不出现 "undefined"；登录页按 `?error=` 显示对应中文提示与"重新登录"按钮；首页含侧边栏、欢迎语、指标卡片、趋势图、快捷操作、最近事件表格，且数据区域标注"示例数据"（FR-017）；`/api/me` 返回 503 时首页显示"服务暂不可用，请稍后重试"和重试按钮（FR-007）
- [X] T031a [P] [US1] 组件与路由测试 `W/src/app/__tests__/not-found.test.tsx`：已登录访问不存在的页面显示"页面不存在"和回到首页的入口；未登录访问不存在的页面先被引导登录（spec 边界情形）
- [X] T032 [P] [US1] `W/e2e/login.spec.ts`：真实 Keycloak 容器 + 真实 platform-service，完成登录并看到首页；错误凭据停留在 Keycloak；刷新与新标签页无需再登录（SC-001、SC-002）

### Implementation for User Story 1

- [X] T033 [P] [US1] `S/src/main/java/tech/toolkit/platform/config/SecurityConfig.java`：资源服务器，校验签名、`iss`、`exp`、自定义 `azp` 断言；`/actuator/health` 免令牌；401 输出 RFC 9457（不含内部细节）
- [X] T034 [P] [US1] `S/src/main/java/tech/toolkit/platform/user/MeResponse.java` 与 `MeController.java`（`GET /api/v1/me`，displayName 与 initial 规则同 T024）
- [X] T035 [P] [US1] `S/src/main/java/tech/toolkit/platform/audit/TokenRejectedListener.java`（只写原因枚举，不含令牌）
- [X] T036 [P] [US1] `W/src/lib/oidc/client.ts`（`openid-client` 配置、issuer 发现）与 `W/src/lib/oidc/login-attempt.ts`（LoginAttempt 的 cookie 读写，10 分钟有效期）
- [X] T037 [US1] `W/src/app/auth/login/route.ts`（依赖 T016、T036）
- [X] T038 [US1] `W/src/app/auth/callback/route.ts`：校验 `state`/`nonce`/PKCE，用 `code` 换令牌，新建会话（依赖 T017、T036），记录 `login_success`/`login_failure`
- [X] T039 [P] [US1] `W/src/lib/service-client/index.ts`（Bearer 转发、错误映射、使用 `types.generated.ts`）
- [X] T040 [US1] `W/src/lib/session/current.ts`（从 cookie 读取会话）与受保护页面守卫：`W/src/app/(shell)/layout.tsx` 在服务端无会话时 302 到 `/auth/login?returnTo=…`
- [X] T041 [US1] `W/src/app/api/me/route.ts`（依赖 T039、T040）
- [X] T042 [P] [US1] `W/src/components/shell/sidebar.tsx`、`topbar.tsx`（顶栏含用户名与头像首字；用户菜单与退出在 US2 补）
- [X] T043 [P] [US1] `W/src/components/home/stat-cards.tsx`、`trend-chart.tsx`、`quick-actions.tsx`、`recent-events.tsx`（按设计稿；数据为静态示例并标注"示例数据"）
- [X] T044 [US1] `W/src/app/(shell)/page.tsx`（首页，组合 T042、T043，取当前用户）
- [X] T045 [P] [US1] `W/src/app/login/page.tsx`：登录入口与 `?error=request_expired|cancelled|idp_unavailable|failed` 的中文提示和重新登录按钮（FR-007，不暴露技术细节）
- [X] T045a [US1] `W/src/app/(shell)/not-found.tsx`：已登录用户看到的"页面不存在"页，带回首页入口（对应 T031a）
- [X] T046 [US1] 回归：运行 T023–T032 全部转绿；`cd platform/platform-service && mvn verify`、`cd platform/platform-web && npm run test:cov && npm run e2e` 通过

**Checkpoint**: US1 可独立演示——登录、首页、刷新不再登录

---

## Phase 4: User Story 2 - 管理员退出登录 (Priority: P1)

**Goal**: 头像菜单 → 退出登录 → 确认；同时结束 Platform 与 Keycloak 会话；退出后后退/直接访问都要求重新登录，再次登录需输入凭据。

**Independent Test**: 登录后退出并确认，再后退/访问首页被要求登录，Keycloak 不静默登录（quickstart 场景 6、7）。

### Tests for User Story 2（先写，确认失败）⚠️

- [X] T047 [P] [US2] `W/tests/unit/logout.test.ts`：`POST /auth/logout` 要求同源（`Origin`/`Sec-Fetch-Site`）与 `X-Requested-With: platform-web`，否则 403 `csrf_failed`；成功→会话销毁、cookie 清除、返回 `redirectUrl`（含 `id_token_hint` 与**固定配置的** `post_logout_redirect_uri`，忽略任何请求参数）；未登录→200 且 `redirectUrl` 为 `/login`（幂等）；记录 `logout`
- [X] T048 [P] [US2] 组件测试 `W/src/components/shell/__tests__/user-menu.test.tsx`、`logout-dialog.test.tsx`：头像菜单含"个人资料""退出登录"；点"退出登录"出现确认框；"取消"关闭且仍登录；"确认退出"调用退出并整页跳转到 `redirectUrl`；键盘可操作、对话框有标签；退出请求返回 403/503 或网络失败时，对话框内显示"退出失败，请重试"并保留登录状态（FR-012、FR-018、FR-007）
- [X] T049 [P] [US2] `W/e2e/logout.spec.ts`：真实 Keycloak，确认退出后回到入口、后退与直接访问 `/` 均被引导登录、再次登录需重新输入凭据（SC-003、US2-3..5）

### Implementation for User Story 2

- [X] T050 [P] [US2] `W/src/lib/security/same-origin.ts`（Origin / Sec-Fetch-Site / 自定义头校验）
- [X] T051 [P] [US2] `W/src/lib/oidc/logout.ts`（构造 Keycloak end_session 地址）
- [X] T052 [US2] `W/src/app/auth/logout/route.ts`（依赖 T017、T050、T051）
- [X] T053 [P] [US2] `W/src/components/shell/user-menu.tsx` 与 `logout-dialog.tsx`（依赖 T022 的 Dialog/DropdownMenu），接入 `topbar.tsx`
- [X] T054 [US2] 回归：T047–T049 转绿，覆盖率不低于 90%

**Checkpoint**: US1 + US2 均可独立工作

---

## Phase 5: User Story 3 - 登录状态过期后的体验 (Priority: P2)

**Goal**: 空闲 30 分钟、绝对 8 小时失效；Keycloak 侧结束会话或禁用用户后，续期被拒即引导重新登录；前端对 401 给出"登录已过期"提示。

**Independent Test**: 登录后在 Keycloak 管理端结束会话并等访问令牌过期，刷新被引导重新登录（quickstart 场景 8）。

### Tests for User Story 3（先写，确认失败）⚠️

- [X] T055 [P] [US3] `W/tests/unit/session-expiry.test.ts`：连续空闲 ≥ 30 分钟失效；创建 ≥ 8 小时失效（即使持续操作）；未满两者不失效；每次受保护页面或 `/api/*` 请求计为活动并重置空闲计时、不改创建时间（SC-010）；失效时记录 `session_expired`
- [X] T056 [P] [US3] `W/tests/unit/token-refresh.test.ts`：访问令牌 30 秒内将过期则先用 refresh token 续期；续期返回 `invalid_grant`→会话销毁；页面请求 302 到登录、API 请求 401（`session_expired`）；platform-service 返回 401 同样处理；续期因网络错误或 Keycloak 不可达失败时**不销毁会话**，`/api/me` 返回 503（`service_unavailable`），恢复后下一次请求正常（FR-010、R5、SC-011）
- [X] T057 [P] [US3] 组件测试 `W/src/app/__tests__/session-expired.test.tsx`：页面内 API 返回 401 时显示"登录已过期，请重新登录"并提供入口，不显示技术性错误详情（US3-2）
- [X] T058 [P] [US3] `W/e2e/expiry.spec.ts`：用 Keycloak Admin API 结束用户会话，等令牌过期后刷新→被引导登录并回到原页面（US3-1、SC-011；测试 realm 的访问令牌有效期设短到 10 秒）

### Implementation for User Story 3

- [X] T059 [US3] `W/src/lib/session/enforce.ts`：空闲/绝对期检查，接入 `current.ts`（T040）与 `/api/*`
- [X] T060 [US3] `W/src/lib/oidc/refresh.ts`：续期与失败即销毁会话；接入 `service-client`（T039）
- [X] T061 [P] [US3] `W/src/lib/api-client.ts`（浏览器侧 fetch 封装，统一处理 401）与 `W/src/components/shell/session-expired-dialog.tsx`
- [X] T062 [US3] 回归：T055–T058 转绿

**Checkpoint**: 过期与失效体验完整

---

## Phase 6: User Story 4 - 桌面端布局合理并为窄屏预留结构 (Priority: P2)

**Goal**: 1280/1440/1920 宽度下完整可用且无横向滚动；结构满足 FR-016 的"可后期自适应"约束；无障碍达标。

**Independent Test**: Playwright 三种宽度走完整流程并通过 axe；按结构评审清单核对（SC-006、SC-009）。

### Tests for User Story 4（先写，确认失败）⚠️

- [X] T063 [P] [US4] `W/e2e/layout.spec.ts`：1280/1440/1920 三种宽度下登录入口、首页、头像菜单、退出确认框全部可见可点，`document.documentElement.scrollWidth <= clientWidth`
- [X] T064 [P] [US4] `W/e2e/a11y.spec.ts`：用 `@axe-core/playwright` 检查登录入口、首页、退出确认框无严重违规；键盘可完成登录入口→菜单→退出的操作（FR-018）
- [X] T065 [P] [US4] `W/tests/unit/layout-structure.test.ts`：结构约束检查——Shell 根、导航栏、内容区、卡片网格、表格容器各自是独立组件；样式中不含固定整页宽度（如 `width: 1440px`）；内容区有 `max-width` 且居中

### Implementation for User Story 4

- [X] T066 [US4] 调整 `W/src/app/(shell)/layout.tsx`、`W/src/components/shell/*`、`W/src/components/home/*`：导航栏与内容区弹性布局，卡片网格 `repeat(auto-fit, minmax(220px, 1fr))`，表格放入 `overflow-x: auto` 容器，内容区 `max-width` 居中（桌面形态，不实现窄屏）
- [X] T067 [P] [US4] 在 `W/AGENTS.md`「后期窄屏适配指南」写明：设计稿中窄屏形态（导航抽屉、单列、表格横向滚动、390px 手机宽度）与对应组件的接入点，后期只加窄屏样式与交互
- [X] T068 [US4] 回归：T063–T065 转绿

**Checkpoint**: 全部用户故事可独立工作

---

## Phase 7: Polish & Cross-Cutting

**Purpose**: 门禁、文档、安全复核、归档

- [X] T069 [P] `W/tests/unit/log-hygiene.test.ts` 与 `S/src/test/java/tech/toolkit/platform/audit/LogHygieneTest.java`：跑完整登录/退出/拒绝流程后，捕获的日志不含密码、令牌、授权码（SC-007）
- [X] T070 [P] `W/scripts/security-check.sh`：校验 `src/lib/**` 均 `import "server-only"`、浏览器包不含 `client_secret` 与令牌、仓库不含秘密
- [X] T071 [P] 补充单元测试把两个子项目行覆盖率提到 ≥ 90%（`mvn verify`、`npm run test:cov`），在各自 AGENTS.md 记录排除路径
- [ ] T072 完整执行 `quickstart.md` 的 12 个验证场景，记录结果于该文件末尾（SC-008：1 小时内跑通）
- [X] T073 [P] 新增 `docs/achieve-specs/platform.md`（已落地需求与领域）与 `docs/system-design/platform.md`（BFF 与业务服务的架构、令牌转发、会话、已知限制），并更新根 `AGENTS.md` 的 Project Context 指向它们（功能完成后归档）
- [X] T074 [P] 在 `W/AGENTS.md` 与 `S/AGENTS.md` 补全"已知限制"：会话在内存、单实例（R4）；Keycloak 侧会话结束的发现延迟（R5）；`master` realm 与"任何 realm 用户可进入"的风险；`azp` 校验的受众范围（R7）
- [X] T075 最终回归：两个子项目 lint、typecheck、全部测试、覆盖率、build、E2E 全部通过

---

## Phase 8: 需求变更——专门登录页（2026-11-30，FR-001、FR-013、FR-015）

**变更**：未登录不再直接跳 Keycloak，而是先到 Platform 的专门登录页 `/login`，在页面点"使用 Keycloak 登录"后才跳转；退出成功后同样回到登录页。**不需要改 Keycloak 配置**：退出后回跳地址仍是 `{PLATFORM_BASE_URL}/`，未登录时 `/` 会重定向到 `/login`。

### Tests（先写，确认失败）⚠️

- [X] T076 [P] [US1] 修改 `W/tests/unit/protected-access.test.ts`：未登录访问任何受保护页面→重定向到 `/login?returnTo=<原路径>`（returnTo 经 `return-to.ts` 校验，非法值回落 `/`），**不再**直接重定向到 `/auth/login`
- [X] T077 [P] [US1] 修改 `W/src/app/login/__tests__/login-page.test.tsx`：登录页含"使用 Keycloak 登录"按钮，链接为 `/auth/login?returnTo=<校验后的 returnTo>`；页面渲染时**不**自动跳转；`?error=` 提示保留；已登录访问 `/login` 重定向到 returnTo（缺省 `/`）
- [X] T078 [P] [US3] 修改 `W/src/app/__tests__/session-expired.test.tsx`：过期提示框的"重新登录"入口指向 `/login?returnTo=<当前路径>`
- [X] T079 [P] [US2] 在 `W/tests/unit/logout.test.ts` 补充：退出的 `redirectUrl` 仍含固定的 `post_logout_redirect_uri={PLATFORM_BASE_URL}/`；并在 `protected-access.test.ts` 新增未登录访问 `/` 得到 `/login?returnTo=%2F`，保证退出后落在登录页

### Implementation

- [X] T080 [US1] 修改 `W/src/lib/session/current.ts`（受保护页面守卫）：未登录/过期重定向到 `/login?returnTo=<原路径>`（依赖 T076）
- [X] T081 [US1] 修改 `W/src/app/login/page.tsx` 与 `login-view.tsx`：接收并校验 `returnTo`；"使用 Keycloak 登录"按钮指向 `/auth/login?returnTo=…`；已登录时服务端重定向到 returnTo；设计稿登录页的"选择登录方式"布局为后期多身份提供方留位（依赖 T077）
- [X] T082 [US3] 修改 `W/src/components/shell/session-expired-dialog.tsx`：重新登录入口改为 `/login?returnTo=…`（依赖 T078）
- [X] T083 [P] 更新 e2e 公共步骤 `W/e2e/support/helpers.ts` 与 `layout.spec.ts`、`a11y.spec.ts`：登录步骤改为"打开受保护页 → 到达 `/login` → 点击"使用 Keycloak 登录"→ 回到首页"，并补充 `/login` 页在三种桌面宽度下无横向滚动与 axe 通过
- [X] T084 在 `W/AGENTS.md` 与 `specs/002-platform-oidc-login/quickstart.md` 场景 7（退出后回到登录页）同步；回归：lint、typecheck、`npm run test:cov`（≥ 90%）、build、`npm run e2e` 全部通过

---

## Dependencies & Execution Order

### Phase 依赖

- **Setup（Phase 1）**：无依赖，立即开始；T007（运维确认）不阻塞编码，但阻塞 E2E 与 quickstart 验证
- **Foundational（Phase 2）**：依赖 Setup；**阻塞所有用户故事**
- **US1（P1）→ US2（P1）→ US3（P2）→ US4（P2）**：US1 是 MVP；US2 复用 US1 的会话与顶栏；US3 在 US1 的会话与 service-client 上加规则；US4 在 US1 的页面上加结构约束与验证。各故事完成后均可独立验证
- **Polish（Phase 7）**：依赖所有想交付的用户故事

### 故事内顺序

- 测试先写且必须先失败（red）→ 实现使其通过（green）→ 重构
- service：配置/安全链（T033）先于 MeController（T034）
- web：LoginAttempt（T036）→ 登录路由（T037）→ 回调（T038）→ 守卫（T040）→ 页面（T044）

### 并行机会

- Setup：T002、T003、T004、T005、T006 可并行
- Foundational：T008–T013（测试）可并行；T014–T022（实现）彼此多为 [P]
- US1：service 侧（T023–T025、T033–T035）与 web 侧（T026–T032、T036–T045）两个子项目可由两人并行
- 不同用户故事在 Foundational 完成后，可按人力并行（US2、US3 依赖 US1 的会话骨架，建议 US1 完成后再开）

### 并行示例（User Story 1 的测试阶段）

```text
S/…/TokenValidationTest.java        W/tests/unit/oidc-login.test.ts
S/…/MeControllerTest.java           W/tests/unit/oidc-callback.test.ts
S/…/TokenRejectedLoggingTest.java   W/tests/unit/service-client.test.ts
```

## Phase 7：OIDC 密钥与登录协议迁入 platform-service（2026-12-01 变更，FR-022~024，R10）

**每组先写失败测试，再实现。**

- [x] T100 契约：`contracts/platform-service-api.yaml` 增加 `/api/v1/oidc/{login,token,refresh,logout-url}`（`security: []`；logout-url 需 post-logout 白名单），web 侧 `npm run gen:api`
- [x] T101 [S] 测试先行：`PlatformPropertiesTest`（新增必填 client-id/secret/allowed-redirect-uris）、`AttemptSealerTest`（篡改/过期/错 state）、`OidcClientServiceTest`、`OidcLoginControllerTest`；`LogHygieneTest` 覆盖 secret/code/token
- [x] T102 [S] 实现 `oidc/` 包与 `SecurityConfig` permitAll；`application.yml`、`.env.example`、`Dockerfile` 同步
- [x] T103 [W] 测试先行：更新 `oidc-login`、`oidc-callback`、`config`、`token-refresh`、`logout` 单测；MSW `service.ts` 增加新端点
- [x] T104 [W] 实现：`config.ts` 删除 OIDC 配置；`service-client` 增加 startLogin/exchangeCode/refresh；login/callback/refresh/logout 改走 service；移除 `openid-client`
- [x] T105 [W] E2E：`fake-service.mjs` 实现新端点；`playwright.config.ts`、`scripts/security-check.sh`、`Dockerfile`、`.env.example`、`AGENTS.md` 去除 web 侧 secret
- [ ] T106 文档归档：`docs/achieve-specs/platform.md`、`docs/system-design/platform.md`、`quickstart.md` 同步；两个子项目门禁（lint/typecheck/test:cov/build/security:check、mvn verify）全绿

## Phase 8：令牌与会话迁入 platform-service（2026-12-01 第二次变更，FR-025/026，R11）

**取代 Phase 7 中 `/token` 返回令牌、`/refresh`、`/logout-url` 与 web 会话的部分。每组先写失败测试，再实现。**

- [x] T110 契约：`platform-service-api.yaml`：`/oidc/token`→`/oidc/session`（返回 `{sessionId, sub}`）；删除 `/oidc/refresh`；`/oidc/logout-url`→`/oidc/logout`（带会话 id，销毁会话并返回 end-session URL）；`/api/v1/me` 与其他业务接口改用 `Authorization: Session <id>`；web 侧 `npm run gen:api`
- [x] T111 [S] 测试先行：`SessionStore`（内存实现：创建、读取、更新、销毁、空闲/绝对过期）、`SessionService`（自动续期、并发续期去重、续期被拒销毁、IdP 不可达保留）、`/oidc/session`、`/oidc/logout`、`/me` 的会话鉴权（缺失/过期/伪造会话 id→401）
- [x] T112 [S] 实现：`session/` 包、会话鉴权过滤器（替换资源服务器 Bearer 链）、`PLATFORM_SESSION_IDLE/ABSOLUTE` 配置；移除公开 `/refresh`
- [x] T113 [W] 测试先行：更新 `oidc-callback`、`logout`、`protected-access`、`session-expiry`、`token-refresh`（删除）、`config` 等；MSW 与 e2e `fake-service` 按新契约
- [x] T114 [W] 实现：删除 web 内存会话与 `refresh.ts`；会话 cookie 直接存 service 的会话 id；`getMe` 带会话 id；`PLATFORM_SESSION_*` 从 web 配置移除
- [x] T115 文档归档与门禁：`docs/`、quickstart、两个 `AGENTS.md`；两子项目门禁与真实 Keycloak 手动验证再走一遍（含访问令牌过期后的续期）

## Implementation Strategy

### MVP 优先

1. Phase 1 Setup → Phase 2 Foundational
2. Phase 3（US1）：能登录、看到首页
3. **停下验证**：按 quickstart 场景 1–5、9、10 演示
4. 其后 US2（退出）同属 P1，建议紧随 US1 一起交付，构成完整"登录 → 首页 → 退出"闭环

### 增量交付

1. Setup + Foundational → 基础就绪
2. + US1 → 可登录（MVP）
3. + US2 → 登录/退出闭环
4. + US3 → 过期体验
5. + US4 → 桌面布局验证与窄屏预留
6. Polish → 门禁、文档、归档

## Notes

- `[P]` = 不同文件、无依赖；每个任务完成后提交（Conventional Commits，说明"为什么"）
- 测试必须先失败再实现；覆盖率不足不得合并
- 任何需求或设计变更：先改 `spec.md`、`plan.md`、`tasks.md`，经用户确认后再继续实现
- 不提交秘密（`PLATFORM_OIDC_CLIENT_SECRET` 只放环境变量）
