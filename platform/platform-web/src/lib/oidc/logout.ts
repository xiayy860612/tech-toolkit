import "server-only";
import { getConfig } from "@/lib/config";
import { logoutSession } from "@/lib/service-client/oidc";

/**
 * 让 platform-service 销毁会话并取 IdP end_session 地址。post_logout_redirect_uri 固定取自配置
 * （`{PLATFORM_BASE_URL}/`），不接受任何请求输入（FR-015）。
 */
export function endSession(sessionId: string): Promise<string> {
  return logoutSession(sessionId, `${getConfig().baseUrl}/`);
}
