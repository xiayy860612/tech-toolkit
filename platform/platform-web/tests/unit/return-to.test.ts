/** @jest-environment node */
import { sanitizeReturnTo } from "@/lib/security/return-to";

describe("sanitizeReturnTo", () => {
  it.each(["/", "/users", "/users?page=2#a", "/a/b/c", "/%2F/x"])("接受站内相对路径 %s", (v) => {
    expect(sanitizeReturnTo(v)).toBe(v);
  });

  it.each([
    "//evil.example",
    "https://x",
    "http://x/",
    "/\\evil",
    "\\evil",
    "",
    "users",
    "/\t/evil",
    "/a\nb",
    "javascript:alert(1)",
  ])("回落 / : %j", (v) => {
    expect(sanitizeReturnTo(v)).toBe("/");
  });

  it.each([undefined, null, 5, {}, ["/a"]])("非字符串 %j 回落 /", (v) => {
    expect(sanitizeReturnTo(v)).toBe("/");
  });
});
