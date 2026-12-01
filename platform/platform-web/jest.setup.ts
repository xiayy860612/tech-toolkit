import "@testing-library/jest-dom";

// 测试用配置（占位值）；web 不持有任何 OIDC 配置，OIDC 由 platform-service 负责；各用例按需覆盖
process.env.PLATFORM_BASE_URL ??= "http://localhost:3000";
process.env.PLATFORM_SERVICE_URL ??= "http://svc.test";
