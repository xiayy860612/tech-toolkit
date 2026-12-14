import * as React from "react";
import { cn } from "@/lib/utils";

/** 原生 select（键盘与读屏天然可用） */
function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn("h-10 rounded-md border border-border bg-surface px-3 text-sm", className)} {...props} />;
}

export { Select };
