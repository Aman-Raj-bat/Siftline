"use client";

import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Kbd } from "@astryxdesign/core/Kbd";
import { Popover } from "@astryxdesign/core/Popover";
import { TopNav, TopNavHeading } from "@astryxdesign/core/TopNav";
import { cn } from "cn";
import { BellIcon, PlusIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { LogoMark } from "@/components/logo";
import { useNotifications, useSystem } from "@/hooks/use-siftline";
import { relativeTime } from "@/lib/format";

const SEEN_KEY = "siftline.notifications.seen";
const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};
const readSeen = () => localStorage.getItem(SEEN_KEY) ?? "";

function Notifications() {
  const { data = [] } = useNotifications();
  const [open, setOpen] = useState(false);
  const seen = new Set(useSyncExternalStore(subscribe, readSeen, () => "").split(","));
  const unread = data.filter((n) => !seen.has(n.id)).length;

  const change = (next: boolean) => {
    setOpen(next);
    if (!next && data.length) {
      localStorage.setItem(SEEN_KEY, data.map((n) => n.id).join(","));
      window.dispatchEvent(new Event("storage"));
    }
  };

  return (
    <Popover
      isOpen={open} onOpenChange={change} alignment="end" padding={0} width="min(22rem, calc(100vw - 2rem))" label="Notifications"
      content={
        <>
          <p className="border-b px-4 py-3 text-sm font-semibold">Notifications</p>
          {data.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing in the last three days</p>
          ) : (
            <ul className="scroll-slim max-h-96 divide-y overflow-y-auto">
              {data.map((n) => (
                <li key={n.id}>
                  <Link href={n.href} onClick={() => change(false)} className="block px-4 py-3 text-sm outline-offset-[-2px] hover:bg-accent">
                    <span className={cn("block", n.level === "error" && "text-destructive", !seen.has(n.id) && "font-semibold")}>{n.title}</span>
                    <span className="mt-0.5 block text-muted-foreground">{[n.detail, relativeTime(n.created_at)].filter(Boolean).join(", ")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      }
    >
      <Button variant="ghost" label={unread ? `Notifications, ${unread} new` : "Notifications"} icon={<Icon icon={BellIcon} size="sm" />} isIconOnly={!unread}>
        {unread > 0 && <span className="figures">{unread}</span>}
      </Button>
    </Popover>
  );
}

export function Topbar({ onSearch }: { onSearch: () => void }) {
  const onSources = usePathname() === "/sources";
  const sifting = (useSystem().data?.active_jobs ?? 0) > 0;
  return (
    <TopNav
      label="Top bar" className="topbar"
      heading={<TopNavHeading heading="Siftline" headingHref="/" logo={<LogoMark sifting={sifting} className="size-6" />} />}
      endContent={
        <>
          <Button variant="secondary" label="Search your library" onClick={onSearch} icon={<Icon icon={SearchIcon} size="sm" />} className="max-sm:hidden" endContent={<Kbd keys="ctrl+k" />}>Search</Button>
          <IconButton variant="ghost" label="Search your library" onClick={onSearch} icon={<Icon icon={SearchIcon} size="sm" />} className="sm:hidden" />
          {/* The Sources page has this as its main button. */}
          {!onSources && (
            <Button variant="ghost" href="/sources?add=1" label="Add source" icon={<Icon icon={PlusIcon} size="sm" />}>
              <span className="max-sm:hidden">Add source</span>
            </Button>
          )}
          <Notifications />
        </>
      }
    />
  );
}
