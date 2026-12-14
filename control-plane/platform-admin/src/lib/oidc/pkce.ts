import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 256 位随机值（base64url，43 字符）：用于 state、nonce、PKCE verifier、会话 id */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/** PKCE S256：BASE64URL(SHA256(verifier)) */
export function challengeS256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/** 常量时间字符串比较（state 校验） */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
