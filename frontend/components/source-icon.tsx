import { cn } from "cn";
import { RssIcon } from "lucide-react";

import type { SourceType } from "@/types/api";

/** Source badges drawn for Siftline: a letterform or glyph per source type. */
export function SourceIcon({ type, className }: { type: SourceType; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("grid size-5 shrink-0 place-items-center rounded-[3px] bg-raised text-[0.7rem] text-foreground font-extrabold [&_svg]:size-[58%]", className)}
    >
      {type === "rss" ? <RssIcon strokeWidth={2.6} />
      : type === "hackernews" ? "Y"
      : type === "arxiv" ? <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round"><path d="M3.5 2.5l9 11" strokeWidth="2.4" /><path d="M12.5 2.5l-9 11" strokeWidth="1.3" /></svg>
      : (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="4" cy="3.5" r="1.6" /><circle cx="4" cy="12.5" r="1.6" /><circle cx="12" cy="5" r="1.6" />
          <path d="M4 5.2v5.6M12 6.7c0 2.6-3 2.7-6.4 3.6" />
        </svg>
      )}
    </span>
  );
}
