"use client";

import { Icon } from "@astryxdesign/core/Icon";
import { SideNav, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isActive, NAV } from "@/components/shell/nav";
import { useAiStatus, useSystem } from "@/hooks/use-siftline";
import { formatNumber, plural, relativeTime } from "@/lib/format";
import type { AiStatus } from "@/types/api";

/** Only the states that need attention. A model that is ready, or switched off on purpose, stays quiet. */
const AI_PROBLEMS: Partial<Record<AiStatus["state"], [string, string]>> = {
  offline: ["AI offline", "Start Ollama to enable"],
  model_missing: ["AI model missing", "Open settings"],
};

function StatusRow({ problem, label, detail }: { problem?: boolean; label: string; detail?: string }) {
  return (
    <span className="flex gap-2.5 text-sm leading-5">
      <span className="flex h-5 items-center"><StatusDot variant={problem ? "warning" : "success"} label={problem ? "Needs attention" : "Working"} /></span>
      <span className="min-w-0">
        <span className="block">{label}</span>
        {detail && <span className="block truncate text-muted-foreground">{detail}</span>}
      </span>
    </span>
  );
}

function Status() {
  const ai = useAiStatus().data;
  const system = useSystem();
  const working = ai ? ai.queue.queued + ai.queue.processing : 0;
  const jobs = system.data?.active_jobs ?? 0;
  const aiProblem = ai && AI_PROBLEMS[ai.state];
  return (
    <Link href="/settings" aria-label="System status, open settings" className="block space-y-2 rounded-md px-2 py-2 hover:bg-sidebar-accent">
      {aiProblem ? <StatusRow problem label={aiProblem[0]} detail={aiProblem[1]} />
      : working > 0 && <StatusRow label={`Analysing ${plural(working, "item")}`} />}
      {system.isError ? <StatusRow problem label="Backend offline" detail="Run scripts\start.ps1" />
      : jobs ? <StatusRow label="Collecting" detail={`${plural(jobs, "source")} to go`} />
      : system.data && (
        <span className="block text-sm text-muted-foreground">
          {system.data.next_collection_at ? `Next collection ${relativeTime(system.data.next_collection_at)}` : "No collection scheduled"}
        </span>
      )}
    </Link>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const system = useSystem().data;
  const counts: Record<string, { value?: number; label: string }> = {
    "/discover": { value: system?.unread, label: "unread" },
    "/saved": { value: system?.saved, label: "saved" },
  };
  return (
    <SideNav aria-label="Main" className="bg-sidebar" footer={<Status />}>
      {NAV.map((group) => (
        <SideNavSection key={group.label} title={group.label}>
          {group.items.filter((item) => !item.inTopbar).map(({ href, label, icon }) => {
            const count = counts[href];
            return (
              <SideNavItem
                key={href} href={href} label={label} icon={<Icon icon={icon} size="sm" />} isSelected={isActive(href, pathname)}
                endContent={count?.value ? <span className="figures text-sm text-muted-foreground">{formatNumber(count.value)}<span className="sr-only"> {count.label}</span></span> : undefined}
              />
            );
          })}
        </SideNavSection>
      ))}
    </SideNav>
  );
}
