/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { getMe } from "@/lib/service-client";
import { ME, SERVICE_URL, createServiceStub } from "../support/msw/service";

const svc = createServiceStub();
const server = setupServer();
beforeAll(() => {
  server.use(...(svc.handlers as never[]));
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  svc.meMode = "ok";
  svc.sessions.set("sid-ok", "user-1");
  svc.meRequests.length = 0;
});
afterEach(() => server.resetHandlers(...(svc.handlers as never[])));
afterAll(() => server.close());

describe("service-client getMe", () => {
  it("携带 Authorization: Session <id> 并返回按契约校验的用户", async () => {
    expect(await getMe("sid-ok")).toEqual({ status: "ok", me: ME });
    expect(svc.meRequests).toEqual(["Session sid-ok"]);
  });

  it("email 为 null 也合法", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => HttpResponse.json({ ...ME, email: null })));
    expect((await getMe("sid-ok")).status).toBe("ok");
  });

  it("401（会话不存在/过期/被销毁）→ unauthenticated", async () => {
    expect(await getMe("unknown")).toEqual({ status: "unauthenticated" });
  });

  it.each([500, 502, 503])("%i → service_unavailable", async (status) => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => new HttpResponse(null, { status })));
    expect(await getMe("sid-ok")).toEqual({ status: "service_unavailable" });
  });

  it("其他非 200（如 403）也视为不可用", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => new HttpResponse(null, { status: 403 })));
    expect(await getMe("sid-ok")).toEqual({ status: "service_unavailable" });
  });

  it("网络错误 → service_unavailable", async () => {
    svc.meMode = "down";
    expect(await getMe("sid-ok")).toEqual({ status: "service_unavailable" });
  });

  it("响应不符合契约（缺 displayName）→ service_unavailable", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => HttpResponse.json({ sub: "x", username: "y", initial: "Y" })));
    expect(await getMe("sid-ok")).toEqual({ status: "service_unavailable" });
  });

  it("响应不是 JSON → service_unavailable", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => new HttpResponse("<html>", { status: 200 })));
    expect(await getMe("sid-ok")).toEqual({ status: "service_unavailable" });
  });
});
