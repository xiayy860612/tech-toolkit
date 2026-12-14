import { problemMessage } from "@/lib/problem-message";
import { can } from "@/lib/permissions";

describe("problemMessage", () => {
  it("401 / 403 / 404 / 5xx 使用固定中文提示", () => {
    expect(problemMessage(401)).toMatch(/登录已过期/);
    expect(problemMessage(403)).toMatch(/没有.*权限/);
    expect(problemMessage(404)).toMatch(/不存在/);
    expect(problemMessage(500)).toMatch(/暂时不可用/);
    expect(problemMessage(503, { status: 503 })).toMatch(/暂时不可用/);
  });
  it("400 / 409 优先使用后端 detail，缺省给出通用提示", () => {
    expect(problemMessage(409, { detail: "用户名已被使用" })).toBe("用户名已被使用");
    expect(problemMessage(400, { detail: "密码需至少 12 个字符" })).toBe("密码需至少 12 个字符");
    expect(problemMessage(404, { detail: "租户不存在" })).toBe("租户不存在");
    expect(problemMessage(409, null)).toMatch(/冲突/);
    expect(problemMessage(400, {})).toMatch(/输入/);
    expect(problemMessage(418)).toMatch(/操作失败/);
  });
});

describe("can", () => {
  const me = { id: "1", username: "a", displayName: "A", platformRoles: [], permissions: ["USER_READ" as const] };
  it("按 permissions 判断，me 缺失为 false", () => {
    expect(can(me, "USER_READ")).toBe(true);
    expect(can(me, "USER_WRITE")).toBe(false);
    expect(can(null, "USER_READ")).toBe(false);
  });
});
