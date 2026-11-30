"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { components } from "@/lib/service-client/types.generated";

export type CurrentUser = components["schemas"]["Me"];

type State = { status: "loading" } | { status: "ready"; user: CurrentUser } | { status: "unavailable" };

interface CurrentUserContextValue {
  state: State;
  retry: () => void;
}

const CurrentUserContext = createContext<CurrentUserContextValue | null>(null);

const goToLogin = () => {
  const returnTo = `${window.location.pathname}${window.location.search}`;
  window.location.assign(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
};

/** 浏览器侧取当前用户：只访问同源 /api/me，令牌从不出现在浏览器 */
export function CurrentUserProvider({
  children,
  onUnauthenticated = goToLogin,
}: {
  children: ReactNode;
  onUnauthenticated?: () => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/me", { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 401) return onUnauthenticated();
        if (!res.ok) return setState({ status: "unavailable" });
        setState({ status: "ready", user: (await res.json()) as CurrentUser });
      } catch {
        if (!cancelled) setState({ status: "unavailable" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt, onUnauthenticated]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo(() => ({ state, retry }), [state, retry]);
  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>;
}

export function useCurrentUser(): CurrentUserContextValue {
  const ctx = useContext(CurrentUserContext);
  if (!ctx) throw new Error("useCurrentUser 必须在 CurrentUserProvider 内使用");
  return ctx;
}
