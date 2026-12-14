import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", {
  variants: {
    variant: {
      neutral: "bg-page text-text border border-border",
      success: "bg-[#e3f4e8] text-[#14532d]",
      danger: "bg-[var(--color-danger-bg)] text-[var(--color-danger-text)]",
      warning: "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]",
    },
  },
  defaultVariants: { variant: "neutral" },
});

function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge };
