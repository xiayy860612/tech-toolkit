/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { getMe } from "@/lib/service-client";
import { ME, SERVICE_URL, VALID_TOKEN, serviceHandlers } from "../support/msw/service";

const server = setupServer(serviceHandlers.me);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("service-client getMe", () => {
  it("携带 Bearer 访问令牌并返回按契约校验的用户", async () => {
    let auth: string | null = null;
    server.use(
      http.get(`${SERVICE_URL}/api/v1/me`, ({ request }) => {
        auth = request.headers.get("authorization");
        return HttpResponse.json(ME);
      }),
    );
    expect(await getMe(VALID_TOKEN)).toEqual({ status: "ok", me: ME });
    expect(auth).toBe(`Bearer ${VALID_TOKEN}`);
  });

  it("email 为 null 也合法", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => HttpResponse.json({ ...ME, email: null })));
    expect((await getMe(VALID_TOKEN)).status).toBe("ok");
  });

  it("401 → unauthenticated（需重新登录）", async () => {
    expect(await getMe("bad")).toEqual({ status: "unauthenticated" });
  });

  it.each([500, 502, 503])("%i → service_unavailable", async (status) => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => new HttpResponse(null, { status })));
    expect(await getMe(VALID_TOKEN)).toEqual({ status: "service_unavailable" });
  });

  it("其他非 200（如 403）也视为不可用", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => new HttpResponse(null, { status: 403 })));
    expect(await getMe(VALID_TOKEN)).toEqual({ status: "service_unavailable" });
  });

  it("网络错误 → service_unavailable", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => HttpResponse.error()));
    expect(await getMe(VALID_TOKEN)).toEqual({ status: "service_unavailable" });
  });

  it("响应不符合契约（缺 displayName）→ service_unavailable", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => HttpResponse.json({ sub: "x", username: "y", initial: "Y" })));
    expect(await getMe(VALID_TOKEN)).toEqual({ status: "service_unavailable" });
  });

  it("响应不是 JSON → service_unavailable", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => new HttpResponse("<html>", { status: 200 })));
    expect(await getMe(VALID_TOKEN)).toEqual({ status: "service_unavailable" });
  });
});
