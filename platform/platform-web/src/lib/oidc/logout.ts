import "server-only";
import { getConfig } from "@/lib/config";
import { buildLogoutUrl as serviceLogoutUrl } from "@/lib/service-client/oidc";

/**
 * 向 platform-service 取 IdP end_session 地址。post_logout_redirect_uri 固定取自配置
 * （`{PLATFORM_BASE_URL}/`），不接受任何请求输入（FR-015）。
 */
export function buildLogoutUrl(idToken?: string): Promise<string> {
  return serviceLogoutUrl(`${getConfig().baseUrl}/`, idToken);
}
