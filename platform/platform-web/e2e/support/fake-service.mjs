// 仅用于测试的假 platform-service（不得在生产路径引用）。
// GET /api/v1/me：用假 IdP 的 JWKS 校验 Bearer 令牌（签名、iss、azp），返回固定用户。
import { createServer } from "node:http";
import { createRemoteJWKSet, jwtVerify } from "jose";

const PORT = Number(process.env.FAKE_SERVICE_PORT ?? 4020);
const ISSUER = process.env.FAKE_IDP_ISSUER ?? "http://localhost:4010/realms/master";
const jwks = createRemoteJWKSet(new URL(`${ISSUER}/protocol/openid-connect/certs`));

const send = (res, status, body, type = "application/json") => {
  res.writeHead(status, { "content-type": type, ...(status === 401 ? { "www-authenticate": "Bearer" } : {}) });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/actuator/health") return send(res, 200, { status: "UP" });
  if (url.pathname !== "/api/v1/me") return send(res, 404, { title: "Not Found", status: 404 });
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
  try {
    if (!m) throw new Error("missing");
    const { payload } = await jwtVerify(m[1], jwks, { issuer: ISSUER });
    if (payload.azp !== (process.env.FAKE_IDP_CLIENT_ID ?? "s2u2m-platform")) throw new Error("bad azp");
    send(res, 200, { sub: payload.sub, username: "alice", displayName: "Alice Admin", email: "alice@example.com", initial: "A" });
  } catch {
    send(res, 401, { type: "about:blank", title: "Unauthorized", status: 401 }, "application/problem+json");
  }
}).listen(PORT, () => console.log(`fake-service on ${PORT}`));
