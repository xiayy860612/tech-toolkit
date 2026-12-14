import type { ReactNode } from "react";
import { LoadError } from "@/components/common/load-error";
import { ContentArea } from "@/components/layout/content-area";
import { Shell } from "@/components/layout/shell";
import { CurrentUserProvider } from "@/components/shell/current-user";
import { SessionExpiredDialog } from "@/components/shell/session-expired-dialog";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { requireSession } from "@/lib/session/current";

/** 受保护页面外壳：无会话 → 重定向 /login?returnTo=<原路径>；tenant-manager 暂不可用 → 提示重试（不踢人） */
export default async function ShellLayout({ children }: { children: ReactNode }) {
  const current = await requireSession();
  if (current.status === "unavailable") {
    return (
      <main className="mx-auto max-w-xl px-8 py-24">
        <LoadError message="服务暂时不可用，请稍后重试" />
      </main>
    );
  }
  return (
    <CurrentUserProvider user={current.me}>
      <Shell sidebar={<Sidebar />} topbar={<Topbar />}>
        <ContentArea>{children}</ContentArea>
      </Shell>
      <SessionExpiredDialog />
    </CurrentUserProvider>
  );
}
