"use client";

import { Button } from "@astryxdesign/core/Button";
import { cn } from "cn";
import { useState } from "react";

import { ContentFilters, filterParams, Pagination, Picker } from "@/components/filters";
import { ItemList, MotionRows } from "@/components/item-card";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/states";
import { useCollect, useContent, useSystem } from "@/hooks/use-siftline";
import { useRemembered, useUrlState } from "@/hooks/use-url-state";
import { plural } from "@/lib/format";

const PAGE_SIZE = 20;
const SORTS = [
  { value: "relevance", label: "Most relevant" },
  { value: "newest", label: "Newest first" },
  { value: "collected", label: "Recently collected" },
];

export function DiscoverView() {
  const url = useUrlState();
  const [remembered, remember] = useRemembered("siftline.discover.sort");
  const sort = [url.get("sort"), remembered].find((choice) => SORTS.some((s) => s.value === choice)) ?? "relevance";
  const params = { ...filterParams(url), sort, page_size: PAGE_SIZE };
  const { data, error, refetch, isPlaceholderData } = useContent(params);
  // While a new sort loads, the rows on screen keep the headings that belong to them.
  const [shownSort, setShownSort] = useState(sort);
  if (!isPlaceholderData && shownSort !== sort) setShownSort(sort);
  const empty = useSystem().data?.items === 0;
  const collect = useCollect();

  return (
    <>
      <PageHeader title="Discover" description={data ? `${plural(data.total, "item")} collected so far` : "Everything Siftline has collected"} />
      <ContentFilters url={url}>
        <Picker label="Sort" value={sort} options={SORTS} onChange={(next) => { remember(next); url.set({ sort: next }); }} />
      </ContentFilters>
      {error && !data ? <ErrorState error={error} onRetry={() => refetch()} />
      : !data ? <ListSkeleton />
      : data.items.length === 0 ? (
        <EmptyState
          title={empty ? "Nothing collected yet" : "No items match these filters"}
          action={empty && <Button variant="primary" label="Collect now" onClick={() => collect.mutate(undefined)} />}
        >
          {empty ? "Collect from your sources and new items will appear here." : "Try a wider date range, or clear a filter."}
        </EmptyState>
      ) : (
        <div className={cn("transition-opacity", isPlaceholderData && "opacity-60")}>
          <MotionRows id="discover" order={JSON.stringify(params)} ready={!isPlaceholderData}>
            <ItemList items={data.items} groupBy={shownSort === "newest" ? "published" : shownSort === "collected" ? "collected" : undefined} />
          </MotionRows>
          <Pagination page={url.page} total={data.total} pageSize={PAGE_SIZE} onChange={(page) => url.set({ page })} />
        </div>
      )}
    </>
  );
}
