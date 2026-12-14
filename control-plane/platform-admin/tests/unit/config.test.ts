/** @jest-environment node */
import { getConfig, loadConfig } from "@/lib/config";

const base = { TENANT_MANAGER_CLIENT_SECRET: "s3cret-value" };

describe("loadConfig", () => {
  it("缺省值", () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({
      baseUrl: "http://localhost:3000",
      tenantManagerUrl: "http://localhost:8081",
      issuer: "http://localhost:8081",
      clientId: "platform-admin",
      clientSecret: "s3cret-value",
      sessionIdleMs: 1_800_000,
      sessionAbsoluteMs: 28_800_000,
      cookieSecure: false,
    });
  });

  it("去掉末尾斜杠；issuer 可与内网地址不同；https 时 cookie Secure", () => {
    const c = loadConfig({
      ...base,
      PLATFORM_ADMIN_BASE_URL: "https://admin.example.com/",
      TENANT_MANAGER_URL: "http://tm:8081//",
      TENANT_MANAGER_ISSUER_URI: "https://id.example.com/",
      PLATFORM_ADMIN_SESSION_IDLE_SECONDS: "60",
      PLATFORM_ADMIN_SESSION_ABSOLUTE_SECONDS: "120",
    });
    expect(c.baseUrl).toBe("https://admin.example.com");
    expect(c.tenantManagerUrl).toBe("http://tm:8081");
    expect(c.issuer).toBe("https://id.example.com");
    expect(c.cookieSecure).toBe(true);
    expect([c.sessionIdleMs, c.sessionAbsoluteMs]).toEqual([60_000, 120_000]);
  });

  it("缺少 client secret 即失败，且错误信息不含任何值", () => {
    expect(() => loadConfig({})).toThrow(/TENANT_MANAGER_CLIENT_SECRET/);
    expect(() => loadConfig({ ...base, TENANT_MANAGER_URL: "not-a-url" })).toThrow(/配置无效/);
    try {
      loadConfig({ ...base, PLATFORM_ADMIN_SESSION_IDLE_SECONDS: "-5" });
    } catch (e) {
      expect(String(e)).not.toContain("s3cret-value");
    }
  });

  it("getConfig 读取 process.env 并缓存", () => {
    const a = getConfig();
    expect(a).toBe(getConfig());
    expect(a.clientId).toBe("platform-admin");
  });
});
