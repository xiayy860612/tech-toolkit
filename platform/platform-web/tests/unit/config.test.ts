/** @jest-environment node */
import { getConfig, loadConfig } from "@/lib/config";

const base = {};

describe("loadConfig", () => {
  it("web 不需要、也不读取任何 OIDC 配置（secret 只在 platform-service）", () => {
    const c = loadConfig({
      PLATFORM_OIDC_ISSUER_URI: "https://kc.example.com/realms/r",
      PLATFORM_OIDC_CLIENT_SECRET: "s3cret",
    });
    expect(c).not.toHaveProperty("oidc");
    expect(JSON.stringify(c)).not.toContain("s3cret");
  });

  it("使用默认值", () => {
    const c = loadConfig(base);
    expect(c.baseUrl).toBe("http://localhost:3000");
    expect(c.serviceUrl).toBe("http://localhost:8080");
    expect(c.cookieSecure).toBe(false);
  });

  it("会话时长由 platform-service 负责：web 不再读取 PLATFORM_SESSION_*", () => {
    const c = loadConfig({ PLATFORM_SESSION_IDLE: "45s", PLATFORM_SESSION_ABSOLUTE: "1d" });
    expect(c).not.toHaveProperty("sessionIdleMs");
    expect(c).not.toHaveProperty("sessionAbsoluteMs");
  });

  it("https 的 BASE_URL 打开 cookieSecure，并去掉尾部斜杠", () => {
    const c = loadConfig({ ...base, PLATFORM_BASE_URL: "https://p.example.com/", PLATFORM_SERVICE_URL: "http://svc:8080/" });
    expect(c.cookieSecure).toBe(true);
    expect(c.baseUrl).toBe("https://p.example.com");
    expect(c.serviceUrl).toBe("http://svc:8080");
  });

  it("拒绝非法 URL", () => {
    expect(() => loadConfig({ ...base, PLATFORM_SERVICE_URL: "not a url" })).toThrow();
  });
});

describe("getConfig", () => {
  it("读取 process.env 并缓存", () => {
    const a = getConfig();
    expect(a.serviceUrl).toBe(process.env.PLATFORM_SERVICE_URL);
    expect(getConfig()).toBe(a);
  });
});
