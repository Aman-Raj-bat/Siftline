"use client";

import { CommandPalette, CommandPaletteInput } from "@astryxdesign/core/CommandPalette";
import { Icon } from "@astryxdesign/core/Icon";
import { useQueryClient } from "@tanstack/react-query";
import { DatabaseIcon, type LucideIcon, PlusIcon, RefreshCwIcon, ScanTextIcon, SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";

import { Grain } from "@/components/item-card";
import { NAV_ITEMS } from "@/components/shell/nav";
import { useCollect, useQueueAnalysis } from "@/hooks/use-siftline";
import { api, API_URL } from "@/lib/api";
import type { ContentType, SearchResults } from "@/types/api";

interface Entry {
  id: string;
  label: string;
  auxiliaryData: { group: string; icon?: LucideIcon; kind?: ContentType; note?: string };
}

const page = (href: string, label: string, icon: LucideIcon): Entry => ({ id: `go:${href}`, label, auxiliaryData: { group: "Go to", icon } });
const ACTIONS: Entry[] = [
  { id: "do:collect", label: "Collect from all sources", auxiliaryData: { group: "Actions", icon: RefreshCwIcon } },
  { id: "do:analyse", label: "Analyse 10 newest items", auxiliaryData: { group: "Actions", icon: ScanTextIcon } },
  { id: "go:/sources?add=1", label: "Add a source", auxiliaryData: { group: "Actions", icon: PlusIcon } },
];
const PAGES = NAV_ITEMS.map(({ href, label, icon }) => page(href, label, icon));
const DOCS: Entry = { id: "do:docs", label: "API documentation", auxiliaryData: { group: "Go to", icon: DatabaseIcon } };

/** Global search and every quick action, one keystroke away. */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const client = useQueryClient();
  const collect = useCollect();
  const analyse = useQueueAnalysis();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const source = useMemo(() => {
    let latest = 0;
    const local = (text: string): Entry[] => {
      const matching = (entry: Entry) => entry.label.toLowerCase().includes(text.toLowerCase());
      return [
        { id: `go:/search?q=${encodeURIComponent(text)}`, label: `Search for “${text}”`, auxiliaryData: { group: "Library", icon: SearchIcon } },
        ...ACTIONS.filter(matching), ...PAGES.filter(matching),
      ];
    };
    return {
      bootstrap: () => [...ACTIONS, ...PAGES, DOCS],
      cancel: () => { latest++; },
      async search(query: string, context?: { update: (items: Entry[]) => void }) {
        const text = query.trim();
        const [first, ...rest] = local(text);
        context?.update([first, ...rest]);
        const mine = ++latest;
        // Wait until typing pauses, so there is one request and not one per letter.
        await new Promise((resolve) => setTimeout(resolve, 180));
        if (mine !== latest) return [first, ...rest];
        const params = { q: text, page_size: 6 };
        const found = await client.fetchQuery({ queryKey: ["search", params], queryFn: () => api.get<SearchResults>("/search", { params }) }).catch(() => null);
        if (!found) return [first, ...rest];
        first.auxiliaryData.note = `${found.total} found`;
        const hits = found.items.map((hit): Entry => ({ id: `go:/item/${hit.id}`, label: hit.title, auxiliaryData: { group: "Library", kind: hit.content_type } }));
        return [first, ...hits, ...rest];
      },
    };
  }, [client]);

  const choose = (id: string) => {
    onOpenChange(false);
    if (id === "do:collect") collect.mutate(undefined);
    else if (id === "do:analyse") analyse.mutate(10);
    else if (id === "do:docs") window.open(`${API_URL}/docs`, "_blank", "noopener");
    else router.push(id.slice(3));
  };

  /** Enter with nothing chosen from the list searches for what was typed. */
  const searchOnEnter = (event: React.KeyboardEvent) => {
    const field = event.target as HTMLInputElement;
    if (event.key !== "Enter" || event.nativeEvent.isComposing || field.getAttribute("aria-activedescendant") || !field.value?.trim()) return;
    event.preventDefault();
    choose(`go:/search?q=${encodeURIComponent(field.value.trim())}`);
  };

  return (
    <CommandPalette<Entry>
      isOpen={open} onOpenChange={onOpenChange} label="Search and commands" searchSource={source} value="" onValueChange={choose}
      input={
        <div className="contents" onKeyDown={searchOnEnter}>
          <CommandPaletteInput label="Search your library or run a command" placeholder="Search your library or run a command" />
        </div>
      }
      emptySearchText="Nothing matches"
      renderItem={(entry) => {
        const { icon, kind, note } = entry.auxiliaryData;
        return (
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <span className="grid size-4 shrink-0 place-items-center text-muted-foreground">{icon ? <Icon icon={icon} size="sm" /> : kind && <Grain kind={kind} />}</span>
            <span className="truncate">{entry.label}</span>
            {note && <span className="figures ml-auto shrink-0 text-sm text-muted-foreground">{note}</span>}
          </span>
        );
      }}
    />
  );
}
