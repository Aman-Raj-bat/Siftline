"use client";

import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState } from "react";

import { DownloadLink } from "@/components/download-link";
import { ContentFilters, filterParams, Pagination } from "@/components/filters";
import { ItemList, MotionRows } from "@/components/item-card";
import { NoteEditor } from "@/components/note-editor";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/states";
import { useDebounced } from "@/hooks/use-debounced";
import { useSaved, useSystem } from "@/hooks/use-siftline";
import { useUrlState } from "@/hooks/use-url-state";
import { API_URL } from "@/lib/api";
import { plural } from "@/lib/format";

const PAGE_SIZE = 20;

export function SavedView() {
  const url = useUrlState();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim(), 250);
  const params = { ...filterParams(url), q, page_size: PAGE_SIZE };
  const { data, error, refetch, isPlaceholderData } = useSaved(params);
  const none = useSystem().data?.saved === 0;

  return (
    <>
      <PageHeader title="Saved Items" description={data ? `${plural(data.total, "item")} kept for later, with your notes` : "Items kept for later, with your notes"}>
        {!none && <Button as={DownloadLink} href={`${API_URL}/api/saved/export`} label="Export as JSON" />}
      </PageHeader>
      {!none && (
        <>
          <div className="mb-3 max-w-md">
            <TextInput type="search" label="Search saved items and notes" isLabelHidden startIcon="search" hasClear value={text} onChange={(value) => { setText(value); if (url.page > 1) url.set({ page: null }); }} placeholder="Search saved items and notes" />
          </div>
          <ContentFilters url={url} />
        </>
      )}
      {error && !data ? <ErrorState error={error} onRetry={() => refetch()} />
      : !data ? <ListSkeleton rows={3} />
      : data.items.length === 0 ? (
        <EmptyState
          title={none ? "Nothing saved yet" : "No saved items match"}
          action={none && <Button variant="primary" href="/discover" label="Browse Discover" />}
        >
          {none ? "Use the bookmark on any item to keep it here and add your own notes." : "Try different words, or clear a filter."}
        </EmptyState>
      ) : (
        <>
          <MotionRows id="saved" order={JSON.stringify(params)} ready={!isPlaceholderData}><ItemList items={data.items}>{(item) => <div className="mt-4"><NoteEditor item={item} /></div>}</ItemList></MotionRows>
          <Pagination page={url.page} total={data.total} pageSize={PAGE_SIZE} onChange={(page) => url.set({ page })} />
        </>
      )}
    </>
  );
}
