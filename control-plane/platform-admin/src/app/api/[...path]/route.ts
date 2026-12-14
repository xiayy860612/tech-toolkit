import "server-only";
import type { NextRequest } from "next/server";
import { handleProxy } from "@/lib/proxy";

type Ctx = { params: Promise<{ path: string[] }> };

const handler = async (request: NextRequest, { params }: Ctx) => handleProxy(request, (await params).path);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
