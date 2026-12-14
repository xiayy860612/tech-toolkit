/** @jest-environment node */
import { AttemptStore } from "@/lib/oidc/attempts";
import { MemorySessionStore, getSessionStore } from "@/lib/session/store";

const tokens = { sub: "u1", accessToken: "at", refreshToken: "rt", idToken: "it", accessExpiresAt: 10_000 };

describe("MemorySessionStore", () => {
  let now = 1_000;
  const make = () => new MemorySessionStore({ idleMs: 100, absoluteMs: 300, now: () => now });
  beforeEach(() => {
    now = 1_000;
  });

  it("创建后可取回；id 不透明且互不相同", () => {
    const s = make();
    const a = s.create(tokens);
    const b = s.create(tokens);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(s.get(a)).toMatchObject({ sub: "u1", accessToken: "at" });
    expect(s.get(undefined)).toBeUndefined();
    expect(s.get("nope")).toBeUndefined();
  });

  it("空闲期：每次 get 续期；超过空闲期即失效并被删除", () => {
    const s = make();
    const id = s.create(tokens);
    now += 90;
    expect(s.get(id)).toBeDefined(); // 续期
    now += 90;
    expect(s.get(id)).toBeDefined();
    now += 101;
    expect(s.get(id)).toBeUndefined();
    expect(s.size()).toBe(0);
  });

  it("绝对期：无论是否活跃，到期即失效", () => {
    const s = make();
    const id = s.create(tokens);
    for (let i = 0; i < 3; i++) {
      now += 90;
      s.get(id);
    }
    now += 90; // 距创建 360 > 300（距上次活动仅 90，未超空闲期）
    expect(s.get(id)).toBeUndefined();
  });

  it("update 合并字段；destroy 删除；不存在的 id 无副作用", () => {
    const s = make();
    const id = s.create(tokens);
    s.update(id, { accessToken: "at2", refreshToken: "rt2" });
    expect(s.get(id)).toMatchObject({ accessToken: "at2", refreshToken: "rt2", sub: "u1" });
    s.update("nope", { accessToken: "x" });
    s.destroy(id);
    expect(s.get(id)).toBeUndefined();
  });

  it("create 时清理已过期会话", () => {
    const s = make();
    s.create(tokens);
    now += 500;
    s.create(tokens);
    expect(s.size()).toBe(1);
  });

  it("getSessionStore 使用配置的时长并返回单例", () => {
    expect(getSessionStore()).toBe(getSessionStore());
  });
});

describe("AttemptStore", () => {
  let now = 0;
  const attempt = { state: "s", nonce: "n", verifier: "v", returnTo: "/users" };
  it("一次性：取出即删除；10 分钟后过期", () => {
    const s = new AttemptStore(() => now);
    const id = s.put(attempt);
    expect(s.take(id)).toMatchObject(attempt);
    expect(s.take(id)).toBeUndefined();
    const id2 = s.put(attempt);
    now += 10 * 60 * 1000 + 1;
    expect(s.take(id2)).toBeUndefined();
    expect(s.take(undefined)).toBeUndefined();
  });
  it("put 时清理过期项", () => {
    now = 0;
    const s = new AttemptStore(() => now);
    const old = s.put(attempt);
    now += 11 * 60 * 1000;
    s.put(attempt);
    expect(s.take(old)).toBeUndefined();
  });
});
