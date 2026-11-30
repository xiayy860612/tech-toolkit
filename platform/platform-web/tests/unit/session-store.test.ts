/** @jest-environment node */
import { MemorySessionStore } from "@/lib/session/memory-store";
import { getSessionStore } from "@/lib/session/store";

const data = () => ({
  sub: "u1",
  createdAt: new Date().toISOString(),
  lastAccessedAt: new Date().toISOString(),
  accessToken: "a",
  accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  refreshToken: "r",
  idToken: "i",
});

describe("MemorySessionStore", () => {
  it("创建、读取、销毁", async () => {
    const s = new MemorySessionStore();
    const created = await s.create(data());
    expect((await s.get(created.id))?.accessToken).toBe("a");
    await s.destroy(created.id);
    expect(await s.get(created.id)).toBeNull();
  });

  it("销毁不存在的 id 不报错", async () => {
    await expect(new MemorySessionStore().destroy("nope")).resolves.toBeUndefined();
  });

  it("update 合并字段，不存在返回 null", async () => {
    const s = new MemorySessionStore();
    const c = await s.create(data());
    const u = await s.update(c.id, { accessToken: "b" });
    expect(u?.accessToken).toBe("b");
    expect(u?.refreshToken).toBe("r");
    expect(await s.update("nope", { accessToken: "x" })).toBeNull();
  });

  it("会话 id 至少 128 位随机（base64url 解码 ≥16 字节），每次不同", async () => {
    const s = new MemorySessionStore();
    const ids = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const c = await s.create(data());
      expect(Buffer.from(c.id, "base64url").length).toBeGreaterThanOrEqual(16);
      expect(c.id).toMatch(/^[A-Za-z0-9_-]+$/);
      ids.add(c.id);
    }
    expect(ids.size).toBe(50);
  });

  it("每次登录新建 id（旧 id 不被复用）", async () => {
    const s = new MemorySessionStore();
    const a = await s.create(data());
    const b = await s.create(data());
    expect(a.id).not.toBe(b.id);
  });
});

describe("getSessionStore", () => {
  it("返回进程级单例", () => {
    expect(getSessionStore()).toBe(getSessionStore());
  });
});
