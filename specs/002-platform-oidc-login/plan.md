# Implementation Plan: 平台管理后台（Platform）登录与退出

**Branch**: `feat/platform-admin-features`（spec 目录 `002-platform-oidc-login`） | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-platform-oidc-login/spec.md`

## Summary

交付 `platform/` 下两个独立子项目的第一个切片：**登录（OIDC 对接 Keycloak）→ 首页 → 退出**。

- **platform-web 是 BFF**（Backend For Frontend）：一个 Next.js 应用，浏览器页面与服务端部分合一。它的服务端部分作为 OIDC 机密客户端与 Keycloak（`https://oidc.s2u2m.com/realms/s2u2m`，client `s2u2m-platform`）完成授权码 + PKCE 登录，令牌只留在服务端，浏览器只持有 `HttpOnly` 会话 cookie；退出时同时结束 Platform 与 Keycloak 会话；并带着用户的访问令牌代表用户调用 platform-service。
- **platform-service 是业务服务**：Spring Boot 资源服务器，只接受 Keycloak 签发的合法 JWT，对 platform-web 提供业务接口。本期仅 `GET /api/v1/me`（由令牌得到当前用户），用来让"令牌校验"在真实调用链上端到端成立，后续管理功能在此基础上增加。它没有登录页、会话、cookie、CSRF。
- 对外只暴露 platform-web；platform-service 只在内网被 platform-web 访问，浏览器从不直接调用它。

关键设计决定与备选见 [research.md](research.md)。

## Technical Context

**Language/Version**: platform-web：TypeScript 5、Node.js LTS；platform-service：Java 21（与仓库 `auth/` 一致）

**Primary Dependencies**:
- platform-web：Next.js 15（App Router，服务端渲染 + Route Handlers）、React 19、Tailwind CSS 4、shadcn/ui（Radix UI）、lucide-react、`openid-client`（OIDC 客户端）、zod
- platform-service：Spring Boot 4.1（Spring Security 7 `oauth2-resource-server`）、Spring Web MVC、Actuator（仅 health）

**Storage**: 无数据库。会话保存在 platform-web 服务进程内存（R4：单实例假设，通过窄接口封装便于以后换共享存储）；platform-service 持有内存会话（`SessionStore` 接口，单实例；R11）。

**Testing**:
- platform-web：Jest + React Testing Library（组件）、Jest（服务端模块：会话、returnTo、续期、退出）、MSW（模拟 Keycloak 端点与 platform-service，按契约校验）、Playwright E2E（1280/1440/1920 三种桌面宽度，真实 Keycloak 容器 + 真实 platform-service）、`@axe-core/playwright`；ESLint、`tsc --noEmit`
- platform-service：JUnit 5 + Spring Boot Test + MockMvc + `spring-security-test`；令牌校验用本地 JWKS 签发测试令牌（正确、过期、错误签发者、错误 `azp`、签名错误）；ArchUnit；JaCoCo；Spotless

**Target Platform**: Linux 服务器（容器化）；浏览器为主流浏览器最近两个主版本，宽度 ≥ 1280px

**Project Type**: web application（BFF + 业务服务）

**Performance Goals**: 已登录状态下首页 2 秒内可见（SC-002）；管理后台低并发，无专门吞吐目标

**Constraints**:
- 令牌不进入浏览器；日志不含密码、令牌、授权码（SC-007）
- 空闲 30 分钟、绝对 8 小时（SC-010），由 platform-web 会话执行
- Keycloak 侧会话结束或用户被禁用后，Platform 最迟在 Keycloak 访问令牌有效期内发现（R5）
- platform-service 只信任 `https://oidc.s2u2m.com/realms/s2u2m` 签发、`azp` 为 `s2u2m-platform` 的令牌（R7）
- 部署相关值全部来自配置，client-secret 只来自 **platform-service** 的环境变量；platform-web 不持有任何 OIDC 配置（FR-022，R10）
- platform-service 新增匿名接口 `/api/v1/oidc/{login,token,refresh}`，仅内网可达，回跳地址白名单（FR-024）；`openid-client` 从 platform-web 移除，OIDC 客户端逻辑改由 platform-service（Nimbus/Spring Security `oauth2-client`）承担

**Scale/Scope**: 管理员级用户，同时在线数十量级；3 个界面（登录入口 / 错误提示、首页、退出确认）+ platform-web 4 个浏览器侧端点 + platform-service 1 个业务端点

## Constitution Check

仓库无 speckit constitution，门禁以根 `AGENTS.md` 为准（见项目记忆"宪章即 AGENTS.md"）。

| 门禁（根 AGENTS.md） | 评估 | 说明 |
|---|---|---|
| 范围与最小改动 | 通过 | 只新增 `platform/` 与 `specs/002-*` |
| 规格先于实现 | 通过 | 本次"web 是 BFF"的职责变更已先更新 spec，再更新 plan，待用户确认后才进入 tasks |
| 测试先行 | 通过（需执行） | tasks.md 每个 story 阶段先列失败测试任务 |
| 契约优先 | 通过 | 两份契约先于实现：`platform-web-bff.yaml`（浏览器 ↔ web）、`platform-service-api.yaml`（web ↔ service）；MSW 与 MockMvc 都按契约校验 |
| 安全与秘密 | 通过 | client-secret 仅环境变量；`.env.example` 只放占位；日志规则见 FR-021 |
| 覆盖率 ≥ 90%（行覆盖率） | 通过（需执行） | web 用 Jest 内置覆盖率；service 用 JaCoCo；排除路径见各子项目 AGENTS.md |
| 子项目 AGENTS.md / CLAUDE.md | 通过（需执行） | 两个子项目各建 `AGENTS.md` 与 `CLAUDE.md`（内容 `@AGENTS.md`） |
| 设计原则（SOLID / YAGNI / KISS） | 通过 | 无数据库；会话存储只留一个替换点；service 只做令牌校验与一个端点 |

设计完成后复核：无违规，**Complexity Tracking 无需填写**。

## Project Structure

### Documentation (this feature)

```text
specs/002-platform-oidc-login/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── platform-web-bff.yaml        # 浏览器 ↔ platform-web
│   └── platform-service-api.yaml    # platform-web ↔ platform-service（Bearer 令牌）
├── checklists/requirements.md
└── tasks.md                         # Phase 2（/speckit-tasks）
```

### Source Code (repository root)

```text
platform/
├── platform-web/                        # Next.js：界面 + BFF
│   ├── AGENTS.md  CLAUDE.md  package.json  next.config.ts  .env.example
│   ├── src/
│   │   ├── app/                         # 路由：(shell)/ 首页、login/ 入口与错误页、auth/（login、callback、logout）、api/me
│   │   ├── components/                  # shell/（侧边栏、顶栏、用户菜单、退出确认）、home/、ui/（shadcn，覆盖率排除）
│   │   ├── lib/                         # 服务端模块（import "server-only"）：config、oidc/、session/、service-client/、security/（returnTo、csrf）、audit/
│   │   └── styles/                      # 设计令牌；布局弹性，预留窄屏
│   ├── tests/{unit,contract,support}/
│   └── e2e/                             # Playwright
└── platform-service/                    # Spring Boot 业务服务（资源服务器）
    ├── AGENTS.md  CLAUDE.md  pom.xml  .env.example
    └── src/
        ├── main/java/tech/toolkit/platform/
        │   ├── PlatformServiceApplication.java
        │   ├── config/                  # 资源服务器安全链、令牌校验（issuer、azp）、属性绑定
        │   ├── user/                    # GET /api/v1/me
        │   └── audit/                   # 鉴权失败等事件日志
        ├── main/resources/application.yml
        └── test/java/tech/toolkit/platform/   # *Test 单元；*IT 集成
```

**Structure Decision**：两个独立子项目，分别构建、测试、门禁（FR-019）。platform-web 的服务端模块一律 `server-only`，保证机密不会打进浏览器包；platform-service 按特性分包。不引入共享库、不建 monorepo 工具（YAGNI）。

## Complexity Tracking

无违规，无需填写。

## Phase 产物

- Phase 0：[research.md](research.md)（R1–R9）
- Phase 1：[data-model.md](data-model.md)、[contracts/platform-web-bff.yaml](contracts/platform-web-bff.yaml)、[contracts/platform-service-api.yaml](contracts/platform-service-api.yaml)、[quickstart.md](quickstart.md)
