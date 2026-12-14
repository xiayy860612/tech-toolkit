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

/** 登录页：账号与密码在 tenant-manager 自带的登录页输入，本应用从不接触密码 */
export function LoginView({ error, returnTo = "/" }: { error?: string; returnTo?: string }) {
  const message = messageFor(error);
  const href = `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
  return (
    <div className="flex min-h-screen">
      <section className="flex min-w-0 flex-1 flex-col justify-center bg-sidebar px-16 text-white">
        <p className="text-4xl font-semibold">控制面管理</p>
        <p className="mt-4 text-lg text-[var(--color-sidebar-text)]">管理用户、平台角色、租户与成员</p>
      </section>
      <main className="flex min-w-0 flex-1 items-center justify-center bg-surface px-8">
        <div className="w-full max-w-sm space-y-6">
          <h1 className="text-2xl font-semibold">登录管理后台</h1>
          {message && (
            <div role="alert" className="rounded-md bg-[var(--color-danger-bg)] p-4 text-sm font-medium text-[var(--color-danger-text)]">
              {message}
            </div>
          )}
          <a href={href} className={buttonVariants({ className: "h-11 w-full" })}>
            {message ? "重新登录" : "登录"}
          </a>
        </div>
      </main>
    </div>
  );
}
