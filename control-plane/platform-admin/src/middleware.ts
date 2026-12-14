import { NextResponse, type NextRequest } from "next/server";

/** 把原始路径（含查询）写入请求头，供服务端守卫构造 returnTo；覆盖任何客户端伪造的同名头 */
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-pathname", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
