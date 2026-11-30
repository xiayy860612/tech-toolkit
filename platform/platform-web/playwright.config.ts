import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: process.env.PLATFORM_BASE_URL ?? "http://localhost:3000" },
});
