/** @jest-environment node */
import { mutate } from "@/lib/mutate";
import { listHref, parseListQuery } from "@/lib/list-params";
import { onSessionExpired } from "@/lib/api-client";

describe("mutate", () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  it("发送自定义头与 JSON 正文，成功返回数据", async () => {
    fetchMock.mockResolvedValue(json(201, { id: "1" }));
    const r = await mutate("POST", "/api/users", { a: 1 });
    expect(r).toEqual({ ok: true, data: { id: "1" } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/users");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ "x-requested-with": "platform-admin", "content-type": "application/json" });
    expect(init.body).toBe('{"a":1}');
  });

  it("204 无正文；无 body 时不带 content-type", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    expect(await mutate("DELETE", "/api/x")).toEqual({ ok: true, data: undefined });
    expect(fetchMock.mock.calls[0][1].headers["content-type"]).toBeUndefined();
  });

  it("problem+json 映射为中文提示；非 JSON 错误体与网络异常也有提示", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { status: 409, detail: "用户名已被使用" }));
    expect(await mutate("POST", "/api/users", {})).toEqual({ ok: false, status: 409, message: "用户名已被使用" });
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    expect(await mutate("PUT", "/api/x", {})).toMatchObject({ ok: false, status: 502, message: expect.stringMatching(/暂时不可用/) });
    fetchMock.mockRejectedValueOnce(new Error("net"));
    expect(await mutate("PUT", "/api/x", {})).toMatchObject({ ok: false, status: 0, message: expect.stringMatching(/网络/) });
  });

  it("401 通知订阅者（登录已过期对话框）", async () => {
    const l = jest.fn();
    const off = onSessionExpired(l);
    fetchMock.mockResolvedValue(json(401, { status: 401 }));
    const r = await mutate("PATCH", "/api/x", {});
    expect(r).toMatchObject({ ok: false, status: 401 });
    expect(l).toHaveBeenCalledTimes(1);
    off();
  });
});

describe("list-params", () => {
  it("解析 q / status / page，非法值回落默认", () => {
    expect(parseListQuery({ q: " bob ", status: "ACTIVE", page: "2" }, ["ACTIVE", "DISABLED"])).toEqual({ q: "bob", status: "ACTIVE", page: 2 });
    expect(parseListQuery({ status: "WAT", page: "-1" }, ["ACTIVE"])).toEqual({ q: "", status: "", page: 0 });
    expect(parseListQuery({ q: ["a", "b"], page: "x" }, [])).toEqual({ q: "a", status: "", page: 0 });
    expect(parseListQuery({ mpage: "3" }, [], "mpage").page).toBe(3);
  });
  it("构造链接：保留过滤条件，page=0 省略", () => {
    expect(listHref("/users", { q: "a b", status: "ACTIVE" }, 2)).toBe("/users?q=a+b&status=ACTIVE&page=2");
    expect(listHref("/users", {}, 0)).toBe("/users");
    expect(listHref("/tenants/1", { q: "" }, 1, "mpage")).toBe("/tenants/1?mpage=1");
  });
});
