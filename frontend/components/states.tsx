"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState as Empty } from "@astryxdesign/core/EmptyState";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { cn } from "cn";

import { ApiError } from "@/lib/api";

export function PageHeader({ title, description, children }: {
  title: string; description?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        <h1 className="display text-3xl leading-tight">{title}</h1>
        {description && <p className="mt-2 max-w-[62ch] text-base text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

/** A titled part of a page. */
export function Section({ id, title, description, action, className, children }: {
  id?: string; title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string; children: React.ReactNode;
}) {
  return (
    <section id={id} className={cn("min-w-0", className)}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="display text-xl leading-7">{title}</h2>
          {description && <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: string; action?: React.ReactNode }) {
  return <Card padding={8}><Empty headingLevel={2} title={title} description={children} actions={action || undefined} /></Card>;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const offline = error instanceof ApiError && error.code === "offline";
  return (
    <div role="alert" className="max-w-2xl rounded-xl bg-card p-6">
      <h2 className="display text-xl leading-7">{offline ? "Can’t reach the backend" : "This could not be loaded"}</h2>
      <p className="mt-2 max-w-[56ch] text-muted-foreground">
        {error instanceof ApiError ? error.message : "Something went wrong while loading this page."}
      </p>
      {offline && <code className="mt-4 inline-block rounded-sm bg-raised px-2.5 py-1.5 font-mono text-xs">scripts\start.ps1</code>}
      {onRetry && <div className="mt-6"><Button label="Try again" onClick={onRetry} /></div>}
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading">
      <Card padding={0}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="space-y-3 border-t px-5 py-5 first:border-t-0">
            <Skeleton width={220} height={14} radius={1} index={i} />
            <Skeleton width="70%" height={20} radius={1} index={i} />
            <Skeleton width="90%" height={14} radius={1} index={i} />
          </div>
        ))}
      </Card>
    </div>
  );
}

export function PanelSkeleton({ height }: { height: number }) {
  return <div role="status" aria-label="Loading"><Skeleton height={height} /></div>;
}
