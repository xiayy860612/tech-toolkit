import "@testing-library/jest-dom";

// 测试用配置（占位值）；各用例按需覆盖
process.env.PLATFORM_ADMIN_BASE_URL ??= "http://localhost:3000";
process.env.TENANT_MANAGER_URL ??= "http://tm.test";
process.env.TENANT_MANAGER_ISSUER_URI ??= "http://issuer.test";
process.env.TENANT_MANAGER_CLIENT_ID ??= "platform-admin";
process.env.TENANT_MANAGER_CLIENT_SECRET ??= "test-client-secret";
