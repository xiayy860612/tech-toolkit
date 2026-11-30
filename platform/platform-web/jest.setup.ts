import "@testing-library/jest-dom";

// 测试用配置（占位值，非真实 secret）；各用例按需覆盖
process.env.PLATFORM_OIDC_ISSUER_URI ??= "https://kc.test/realms/master";
process.env.PLATFORM_OIDC_CLIENT_SECRET ??= "test-client-secret";
process.env.PLATFORM_BASE_URL ??= "http://localhost:3000";
process.env.PLATFORM_SERVICE_URL ??= "http://svc.test";
