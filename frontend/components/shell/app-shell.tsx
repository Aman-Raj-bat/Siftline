"use client";

import { AppShell as Shell } from "@astryxdesign/core/AppShell";
import { Banner } from "@astryxdesign/core/Banner";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, ViewTransition } from "react";

import { CommandMenu } from "@/components/shell/command-menu";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { toast } from "@/components/toast";
import { pageArrived } from "@/hooks/use-motion";
import { useAiStatus, useRefresh, useSystem } from "@/hooks/use-siftline";

/** Refreshes every view when background work finishes, so numbers are never stale. */
function useBackgroundWork() {
  const refresh = useRefresh();
  const jobs = useSystem().data?.active_jobs;
  const analysed = useAiStatus().data?.queue.completed;
  const last = useRef({ jobs, analysed });

  useEffect(() => {
    const before = last.current;
    last.current = { jobs, analysed };
    if (before.jobs && jobs === 0) {
      toast.success("Collection finished");
      void refresh();
    } else if ((before.jobs ?? 0) > (jobs ?? 0)) {
      void refresh(["content", "dashboard", "sources", "jobs", "notifications", "topics"]);
    }
    if (before.analysed !== undefined && analysed !== undefined && analysed !== before.analysed) {
      void refresh(["content", "dashboard", "item", "saved", "trends"]);
    }
  }, [jobs, analysed, refresh]);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [search, setSearch] = useState(false);
  const demo = useSystem().data?.demo;
  useBackgroundWork();
  useLayoutEffect(pageArrived, [pathname]);

  return (
    <Shell
      height="auto" variant="section" topNav={<Topbar onSearch={() => setSearch(true)} />} sideNav={<Sidebar />}
      banner={demo ? <Banner status="warning" container="section" title="Demo data. Every item here is an invented sample, not live information" /> : undefined}
    >
      <div className="mx-auto w-full max-w-[84rem] px-4 pt-8 pb-24 md:px-8">
        <ViewTransition key={pathname} enter="page-in" exit="page-out" default="none"><div data-page>{children}</div></ViewTransition>
      </div>
      <CommandMenu open={search} onOpenChange={setSearch} />
    </Shell>
  );
}
