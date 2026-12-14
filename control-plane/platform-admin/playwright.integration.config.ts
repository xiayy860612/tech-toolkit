import { defineConfig } from "@playwright/test";

// 联调用例：真实 tenant-manager（jar）+ 真实 Postgres（一次性 docker 容器），见 e2e-integration/support/stack.ts。
// 前端由 webServer 启动；后端与数据库由 globalSetup 启动、结束时清理。所有密钥/secret 均为本次运行临时生成。
export const IT = {
  web: "http://localhost:3101",
  tm: "http://localhost:8082",
  clientSecret: "it-client-secret-0123456789",
  adminUsername: "it-admin",
  adminPassword: "it-admin-password-12345",
};

export default defineConfig({
  testDir: "./e2e-integration",
  testMatch: /.*\.spec\.ts/,
  globalSetup: "./e2e-integration/support/stack.ts",
  workers: 1,
  timeout: 60_000,
  use: { baseURL: IT.web },
  webServer: {
    command: "npm run build && npx next start -p 3101",
    url: `${IT.web}/login`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      PLATFORM_ADMIN_BASE_URL: IT.web,
      TENANT_MANAGER_URL: IT.tm,
      TENANT_MANAGER_ISSUER_URI: IT.tm,
      TENANT_MANAGER_CLIENT_ID: "platform-admin",
      TENANT_MANAGER_CLIENT_SECRET: IT.clientSecret,
    },
  },
});
