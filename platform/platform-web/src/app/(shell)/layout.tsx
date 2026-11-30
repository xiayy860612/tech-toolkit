import type { ReactNode } from "react";
import { ContentArea } from "@/components/layout/content-area";
import { Shell } from "@/components/layout/shell";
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
      <Shell sidebar={<Sidebar />} topbar={<ConnectedTopbar />}>
        <ContentArea>{children}</ContentArea>
      </Shell>
      <SessionExpiredDialog />
    </CurrentUserProvider>
  );
}
