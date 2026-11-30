/** @jest-environment node */
import { getConfig, loadConfig, parseDuration } from "@/lib/config";

const base = {
  PLATFORM_OIDC_ISSUER_URI: "https://kc.example.com/realms/r",
  PLATFORM_OIDC_CLIENT_SECRET: "s3cret",
};

describe("loadConfig", () => {
  it("缺少 PLATFORM_OIDC_CLIENT_SECRET 时抛错", () => {
    expect(() => loadConfig({ PLATFORM_OIDC_ISSUER_URI: base.PLATFORM_OIDC_ISSUER_URI })).toThrow(
      /PLATFORM_OIDC_CLIENT_SECRET/,
    );
  });

  it("空白 secret 视为缺失", () => {
    expect(() => loadConfig({ ...base, PLATFORM_OIDC_CLIENT_SECRET: "  " })).toThrow();
  });

  it("使用默认值并解析 30m / 8h", () => {
    const c = loadConfig(base);
    expect(c.oidc.clientId).toBe("s2u2m-platform");
    expect(c.sessionIdleMs).toBe(30 * 60_000);
    expect(c.sessionAbsoluteMs).toBe(8 * 3_600_000);
    expect(c.baseUrl).toBe("http://localhost:3000");
    expect(c.cookieSecure).toBe(false);
  });

  it("https 的 BASE_URL 打开 cookieSecure，并去掉尾部斜杠", () => {
    const c = loadConfig({ ...base, PLATFORM_BASE_URL: "https://p.example.com/", PLATFORM_SERVICE_URL: "http://svc:8080/" });
    expect(c.cookieSecure).toBe(true);
    expect(c.baseUrl).toBe("https://p.example.com");
    expect(c.serviceUrl).toBe("http://svc:8080");
  });

  it("接受自定义时长", () => {
    const c = loadConfig({ ...base, PLATFORM_SESSION_IDLE: "45s", PLATFORM_SESSION_ABSOLUTE: "1d" });
    expect(c.sessionIdleMs).toBe(45_000);
    expect(c.sessionAbsoluteMs).toBe(86_400_000);
  });

  it.each(["abc", "10", "-5m", "0m", "5x"])("拒绝非法时长 %s", (v) => {
    expect(() => loadConfig({ ...base, PLATFORM_SESSION_IDLE: v })).toThrow();
  });

  it("拒绝非法 URL", () => {
    expect(() => loadConfig({ ...base, PLATFORM_SERVICE_URL: "not a url" })).toThrow();
  });
});

describe("parseDuration", () => {
  it("解析 s/m/h/d", () => {
    expect(parseDuration("2h")).toBe(7_200_000);
  });
  it("非法返回 null", () => {
    expect(parseDuration("x")).toBeNull();
  });
});

describe("getConfig", () => {
  it("读取 process.env 并缓存", () => {
    const a = getConfig();
    expect(a.oidc.clientSecret).toBe(process.env.PLATFORM_OIDC_CLIENT_SECRET);
    expect(getConfig()).toBe(a);
  });
});
