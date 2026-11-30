import { buttonVariants } from "@/components/ui/button";

const MESSAGES = {
  request_expired: "登录请求已失效，请重新登录",
  cancelled: "你已取消登录",
  idp_unavailable: "登录服务暂时不可用，请稍后重试",
  failed: "登录失败，请重试",
} as const;

type ErrorCode = keyof typeof MESSAGES;

/** 未知的 error 值一律按 failed 处理，不回显原始值，也不暴露技术细节 */
export function messageFor(error: string | undefined): string | null {
  if (error === undefined) return null;
  return MESSAGES[(error in MESSAGES ? error : "failed") as ErrorCode];
}

interface Provider {
  id: string;
  label: string;
  /** /auth/login 是 Route Handler（整页跳转到身份提供方） */
  href: (returnTo: string) => string;
}

/** 登录方式列表；以后增加身份提供方，只需在此并列加一项 */
const PROVIDERS: Provider[] = [
  { id: "keycloak", label: "使用 Keycloak 登录", href: (rt) => `/auth/login?returnTo=${encodeURIComponent(rt)}` },
];

export function LoginView({ error, returnTo = "/" }: { error?: string; returnTo?: string }) {
  const message = messageFor(error);
  return (
    <div className="flex min-h-screen">
      <section className="flex min-w-0 flex-1 flex-col justify-center bg-sidebar px-16 text-white">
        <p className="text-4xl font-semibold">平台管理</p>
        <p className="mt-4 text-lg text-[var(--color-sidebar-text)]">统一管理身份、应用与访问权限</p>
      </section>
      <main className="flex min-w-0 flex-1 items-center justify-center bg-surface px-8">
        <div className="w-full max-w-sm space-y-6">
          <h1 className="text-2xl font-semibold">登录管理后台</h1>
          {message ? (
            <div role="alert" className="space-y-3 rounded-md bg-[var(--color-danger-bg)] p-4 text-[var(--color-danger-text)]">
              <p className="text-sm font-medium">{message}</p>
              <a href={PROVIDERS[0].href(returnTo)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                重新登录
              </a>
            </div>
          ) : (
            <section aria-labelledby="login-methods" className="space-y-3">
              <h2 id="login-methods" className="text-sm font-medium text-muted">
                选择登录方式
              </h2>
              <ul className="space-y-3">
                {PROVIDERS.map((p) => (
                  <li key={p.id}>
                    <a href={p.href(returnTo)} className={buttonVariants({ className: "h-11 w-full" })}>
                      {p.label}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
