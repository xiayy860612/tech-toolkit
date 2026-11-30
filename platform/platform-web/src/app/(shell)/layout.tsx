import type { ReactNode } from "react";
import { ConnectedTopbar } from "@/components/shell/topbar";
import { CurrentUserProvider } from "@/components/shell/current-user";
import { SessionExpiredDialog } from "@/components/shell/session-expired-dialog";
import { Sidebar } from "@/components/shell/sidebar";
import { requireSession } from "@/lib/session/current";

/** 受保护页面外壳：无会话 → 302 /auth/login?returnTo=<原路径> */
export default async function ShellLayout({ children }: { children: ReactNode }) {
  await requireSession();
  return (
    <CurrentUserProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <ConnectedTopbar />
          <main className="flex-1 px-8 py-6">
            <div className="mx-auto w-full max-w-[var(--content-max-width)]">{children}</div>
          </main>
        </div>
      </div>
      <SessionExpiredDialog />
    </CurrentUserProvider>
  );
}
