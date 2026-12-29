"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ContentFilters, filterParams, Pagination, Segmented } from "@/components/filters";
import { ItemList, MotionRows } from "@/components/item-card";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/states";
import { useSearch, useTopics } from "@/hooks/use-siftline";
import { useUrlState } from "@/hooks/use-url-state";
import { plural } from "@/lib/format";

const PAGE_SIZE = 20;

function SearchBox({ value, onSearch }: { value: string; onSearch: (text: string) => void }) {
  const [text, setText] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Search as you type, once typing pauses.
    if (text.trim() === value) return;
    const timer = setTimeout(() => onSearch(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text, value, onSearch]);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(text.trim());
      }}
      className="mb-8 flex items-center gap-4 rounded-xl border border-input bg-card px-4 outline-white focus-within:outline-2 sm:px-5"
    >
      <Icon icon={SearchIcon} size="md" color="secondary" />
      <input
        ref={input} autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={300}
        aria-label="Search your library" placeholder="Search your library"
        className="h-16 min-w-0 flex-1 bg-transparent text-xl outline-none placeholder:text-muted-foreground"
      />
      {text && <Button variant="ghost" label="Clear search" onClick={() => { setText(""); onSearch(""); input.current?.focus(); }}>Clear</Button>}
    </form>
  );
}

export function SearchView() {
  const url = useUrlState();
  const query = url.get("q");
  const sort = url.get("sort") || "relevance";
  const params = { ...filterParams(url), q: query, sort, page_size: PAGE_SIZE };
  const { data, error, refetch, isPlaceholderData } = useSearch(params);
  const topics = (useTopics().data ?? []).filter((t) => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 24);
  // A search opened from the command menu changes the URL, not this box, so remount it then.
  const typed = useRef(query);
  const [boxKey, setBoxKey] = useState(0);
  useEffect(() => {
    if (query !== typed.current) {
      typed.current = query;
      setBoxKey((key) => key + 1);
    }
  }, [query]);

  return (
    <>
      <h1 className="sr-only">Search</h1>
      <SearchBox key={boxKey} value={query} onSearch={(q) => { typed.current = q; url.set({ q }); }} />
      {query && (
        <ContentFilters url={url}>
          <Segmented
            label="Sort results" value={sort} onChange={(next) => url.set({ sort: next === "relevance" ? null : next })}
            options={[{ value: "relevance", label: "Best match" }, { value: "newest", label: "Newest" }]}
          />
        </ContentFilters>
      )}
      {!query ? (
        <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_17rem]">
          {topics.length > 0 && (
            <section>
              <h2 className="display mb-4 text-xl">Topics in your library</h2>
              <Card padding={5}><ul className="columns-1 gap-x-10 sm:columns-2">
                {topics.map((t) => (
                  <li key={t.slug} className="break-inside-avoid border-b">
                    <button
                      type="button" onClick={() => { typed.current = ""; url.set({ q: t.name }); }}
                      className="group flex w-full items-baseline justify-between gap-4 py-2.5 text-left "
                    >
                      <span className="underline-offset-4 group-hover:underline">{t.name}</span>
                      <span aria-hidden className="figures font-normal text-muted-foreground">{t.count}</span>
                    </button>
                  </li>
                ))}
              </ul></Card>
            </section>
          )}
          <section>
            <h2 className="display text-xl">Search tips</h2>
            <dl className="mt-4 space-y-4 text-muted-foreground">
              <div><dt className="font-semibold text-foreground">“open source”</dt><dd>Quotes find the exact phrase.</dd></div>
              <div><dt className="font-semibold text-foreground">agents -crypto</dt><dd>A minus sign leaves a word out.</dd></div>
              <div><dt className="font-semibold text-foreground">What is searched</dt><dd>Titles, text, keywords and AI summaries.</dd></div>
            </dl>
          </section>
        </div>
      )
      : error && !data ? <ErrorState error={error} onRetry={() => refetch()} />
      : !data ? <ListSkeleton />
      : (
        <div className={cn("transition-opacity", isPlaceholderData && "opacity-60")}>
          <p role="status" className="mb-4 text-muted-foreground">
            {plural(data.total, "result")} for “{query}”
            {data.engine === "basic" && " using basic matching, because full-text search is unavailable"}
          </p>
          {data.items.length === 0 ? (
            <EmptyState title="No results">
              Nothing in your library matches every word. Try fewer words, or clear a filter.
            </EmptyState>
          ) : (
            <>
              <MotionRows id="search" order={JSON.stringify(params)} ready={!isPlaceholderData}><ItemList items={data.items} /></MotionRows>
              <Pagination page={url.page} total={data.total} pageSize={PAGE_SIZE} onChange={(page) => url.set({ page })} />
            </>
          )}
        </div>
      )}
    </>
  );
}
