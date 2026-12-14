/** @jest-environment node */
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

describe("middleware", () => {
  it("把原始路径（含查询）写入 x-pathname，覆盖客户端伪造的同名头", () => {
    const res = middleware(new NextRequest("http://localhost:3000/users?q=a", { headers: { "x-pathname": "/forged" } }));
    expect(res.headers.get("x-middleware-request-x-pathname")).toBe("/users?q=a");
  });
});
