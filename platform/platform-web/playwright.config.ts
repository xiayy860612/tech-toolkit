import { defineConfig } from "@playwright/test";

// E2E 使用 e2e/support 下的假 IdP 与假 platform-service（仅测试用），不依赖真实 Keycloak。
// client secret 只交给假 service（模拟真实部署：secret 只在 platform-service）；web 进程不拿任何 OIDC 配置。
const WEB = "http://localhost:3100";
const IDP = "http://localhost:4010";
const SERVICE = "http://localhost:4020";
const SECRET = "e2e-client-secret";

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  workers: 1,
  use: { baseURL: WEB },
  webServer: [
    {
      command: "node e2e/support/fake-idp.mjs",
      url: `${IDP}/health`,
      reuseExistingServer: false,
      env: { FAKE_IDP_ACCESS_TOKEN_TTL: "10", FAKE_IDP_POST_LOGOUT_URI: `${WEB}/`, FAKE_IDP_CLIENT_SECRET: SECRET },
    },
    {
      command: "node e2e/support/fake-service.mjs",
      url: `${SERVICE}/actuator/health`,
      reuseExistingServer: false,
      env: { FAKE_IDP_CLIENT_SECRET: SECRET, FAKE_IDP_URL: IDP, FAKE_WEB_URL: WEB },
    },
    {
      command: "npm run build && npx next start -p 3100",
      url: `${WEB}/login`,
      timeout: 240_000,
      reuseExistingServer: false,
      env: {
        PLATFORM_BASE_URL: WEB,
        PLATFORM_SERVICE_URL: SERVICE,
      },
    },
  ],
});
