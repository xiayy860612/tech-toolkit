/** @jest-environment node */
import { logAudit } from "@/lib/audit";

describe("logAudit", () => {
  let spy: jest.SpyInstance;
  beforeEach(() => {
    spy = jest.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => spy.mockRestore());

  const last = () => JSON.parse(spy.mock.calls.at(-1)![0] as string);

  it("只输出 event/sub/reason/ts/requestId", () => {
    logAudit({ event: "login_success", sub: "u1", requestId: "r1" });
    const rec = last();
    expect(Object.keys(rec).sort()).toEqual(["event", "requestId", "sub", "ts"]);
    expect(rec.event).toBe("login_success");
    expect(new Date(rec.ts).toISOString()).toBe(rec.ts);
  });

  it("带 reason 的失败事件", () => {
    logAudit({ event: "login_failure", reason: "request_expired" });
    expect(last().reason).toBe("request_expired");
  });

  it("剔除密码、令牌、授权码、state、nonce 等额外字段", () => {
    const secrets = {
      password: "pw-123",
      access_token: "tok-a",
      refreshToken: "tok-r",
      id_token: "tok-i",
      code: "authcode-9",
      state: "st-1",
      nonce: "no-1",
    };
    logAudit({ event: "logout", sub: "u1", ...secrets } as never);
    const line = spy.mock.calls.at(-1)![0] as string;
    for (const v of Object.values(secrets)) expect(line).not.toContain(v);
    expect(Object.keys(last()).sort()).toEqual(["event", "sub", "ts"]);
  });

  it("支持 session_expired 事件", () => {
    logAudit({ event: "session_expired" });
    expect(last().event).toBe("session_expired");
  });
});
