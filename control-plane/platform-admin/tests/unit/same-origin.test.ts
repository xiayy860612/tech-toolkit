/** @jest-environment node */
import { isSameOrigin } from "@/lib/security/same-origin";

const BASE = "http://localhost:3000";
const req = (headers: Record<string, string>) => new Request(`${BASE}/x`, { method: "POST", headers });

describe("isSameOrigin", () => {
  it("Origin 与 Sec-Fetch-Site 均为同源则通过", () => {
    expect(isSameOrigin(req({ origin: BASE, "sec-fetch-site": "same-origin" }), BASE)).toBe(true);
    expect(isSameOrigin(req({ origin: BASE }), BASE)).toBe(true);
    expect(isSameOrigin(req({ "sec-fetch-site": "same-origin" }), BASE)).toBe(true);
  });
  it("两者都缺、跨源、cross-site 一律拒绝", () => {
    expect(isSameOrigin(req({}), BASE)).toBe(false);
    expect(isSameOrigin(req({ origin: "http://evil.test" }), BASE)).toBe(false);
    expect(isSameOrigin(req({ origin: BASE, "sec-fetch-site": "cross-site" }), BASE)).toBe(false);
  });
});
