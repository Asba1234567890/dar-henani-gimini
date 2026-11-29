import * as React from "react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ElementType;
  tone?: "default" | "primary" | "accent" | "success" | "warning";
  className?: string;
}) {
  const toneStyles: Record<string, string> = {
    default: "bg-muted text-text-secondary",
    primary: "bg-primary/10 text-primary",
    accent: "bg-accent/15 text-accent-dark",
    success: "bg-success-bg text-success",
    warning: "bg-warning-bg text-warning",
  };

  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 break-words text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">
          {label}
        </p>
        {Icon && (
          <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full sm:h-9 sm:w-9", toneStyles[tone])}>
            <Icon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </div>
        )}
      </div>
      <p className="mt-2 font-display text-xl font-medium leading-tight text-text-primary sm:text-2xl">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-text-secondary">{hint}</p>}
    </Card>
  );
}
