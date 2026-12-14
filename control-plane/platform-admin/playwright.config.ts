import { defineConfig } from "@playwright/test";

// E2E 使用 e2e/support 下的假 tenant-manager（OIDC Provider + /api/v1，仅测试用），不依赖真实后端与数据库。
// client secret 只在服务端环境（假 tenant-manager 与 BFF 进程）；浏览器侧永远拿不到。
const WEB = "http://localhost:3100";
const TM = "http://localhost:4010";
const SECRET = "e2e-client-secret";

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  workers: 1,
  timeout: 60_000,
  use: { baseURL: WEB },
  webServer: [
    {
      command: "node e2e/support/fake-tenant-manager.mjs",
      url: `${TM}/health`,
      reuseExistingServer: false,
      env: { FAKE_TM_CLIENT_SECRET: SECRET, FAKE_TM_POST_LOGOUT_URI: `${WEB}/`, FAKE_TM_ACCESS_TOKEN_TTL: "10" },
    },
    {
      command: "npm run build && npx next start -p 3100",
      url: `${WEB}/login`,
      timeout: 240_000,
      reuseExistingServer: false,
      env: {
        PLATFORM_ADMIN_BASE_URL: WEB,
        TENANT_MANAGER_URL: TM,
        TENANT_MANAGER_ISSUER_URI: TM,
        TENANT_MANAGER_CLIENT_ID: "platform-admin",
        TENANT_MANAGER_CLIENT_SECRET: SECRET,
      },
    },
  ],
});
