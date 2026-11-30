import "server-only";
import * as oidc from "openid-client";
import { getConfig } from "@/lib/config";
import { getOidcConfig } from "./client";

/**
 * 构造 Keycloak end_session 地址。post_logout_redirect_uri 固定取自配置（`{PLATFORM_BASE_URL}/`），
 * 不接受任何请求输入（FR-015）。
 */
export async function buildLogoutUrl(idToken?: string): Promise<string> {
  const { baseUrl, oidc: c } = getConfig();
  const config = await getOidcConfig();
  const params: Record<string, string> = { client_id: c.clientId, post_logout_redirect_uri: `${baseUrl}/` };
  if (idToken) params.id_token_hint = idToken;
  return oidc.buildEndSessionUrl(config, params).href;
}
