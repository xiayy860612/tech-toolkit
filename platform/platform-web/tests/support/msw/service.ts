import { http, HttpResponse } from "msw";
import type { components } from "@/lib/service-client/types.generated";

export const SERVICE_URL = "http://svc.test";
export const VALID_TOKEN = "at-valid";

export const ME: components["schemas"]["Me"] = {
  sub: "user-1",
  username: "alice",
  displayName: "Alice Admin",
  email: "alice@example.com",
  initial: "A",
};

/** platform-service 桩：响应形状遵循 contracts/platform-service-api.yaml */
export const serviceHandlers = {
  me: http.get(`${SERVICE_URL}/api/v1/me`, ({ request }) =>
    request.headers.get("authorization") === `Bearer ${VALID_TOKEN}`
      ? HttpResponse.json(ME)
      : HttpResponse.json(
          { type: "about:blank", title: "Unauthorized", status: 401 },
          { status: 401, headers: { "content-type": "application/problem+json", "www-authenticate": "Bearer" } },
        ),
  ),
};
