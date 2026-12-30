"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { Switch } from "@astryxdesign/core/Switch";
import { cn } from "cn";
import { EllipsisIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Pagination } from "@/components/filters";
import { JobTable } from "@/components/job-table";
import { SourceDialog } from "@/components/source-dialog";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Section } from "@/components/states";
import { showError, useCollect, useJobs, useSettings, useSourceMutations, useSources, useSystem } from "@/hooks/use-siftline";
import { useUrlState } from "@/hooks/use-url-state";
import { formatInterval, formatNumber, plural, relativeTime, safeHref, SOURCE_LABELS } from "@/lib/format";
import type { Source } from "@/types/api";

function SourceRow({ source, onEdit, onDelete, onHistory }: { source: Source; onEdit: () => void; onDelete: () => void; onHistory: () => void }) {
  const { update } = useSourceMutations();
  const collect = useCollect();
  const busy = source.active_job !== null;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 border-t px-4 py-4 first:border-t-0 sm:px-5 lg:grid-cols-[minmax(0,1fr)_6rem_13rem_auto]">
      <div className={cn("min-w-0", !source.enabled && "text-muted-foreground")}>
        <h2 className="text-lg leading-snug font-semibold break-words">{source.name}</h2>
        <a href={safeHref(source.url)} target="_blank" rel="noopener noreferrer" title={source.url} className="block truncate text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          {source.type === "rss" && `${SOURCE_LABELS.rss}, `}{source.url.replace(/^https?:\/\/(www\.)?/, "")}
        </a>
        {source.last_error && <p className="mt-1.5 text-sm text-destructive">{source.last_error}</p>}
      </div>
      <Link href={`/discover?source=${source.id}`} className="group text-right">
        <span className="figures block text-lg leading-6 font-semibold decoration-1 underline-offset-4 group-hover:underline">{formatNumber(source.item_count)}</span>
        <span className="text-sm text-muted-foreground">{source.item_count === 1 ? "item" : "items"}</span>
      </Link>
      <p className="text-sm leading-snug">
        <span className="block max-lg:inline">{source.enabled ? formatInterval(source.interval_minutes) : "Turned off"}</span>
        <span className="text-muted-foreground max-lg:before:content-[',_']">
          {source.active_job === "running" ? "collecting now" : source.active_job === "queued" ? "waiting its turn" : source.last_success_at ? `collected ${relativeTime(source.last_success_at)}` : "not collected yet"}
        </span>
      </p>
      <div className="flex items-center justify-end gap-1">
        <DropdownMenu
          alignment="end" hasChevron={false} menuWidth={184}
          button={{ label: `More options for ${source.name}`, variant: "ghost", isIconOnly: true, icon: <Icon icon={EllipsisIcon} size="sm" /> }}
        >
          <DropdownMenuItem label="Collect now" isDisabled={busy || collect.isPending} onClick={() => collect.mutate(source.id)} />
          <DropdownMenuItem label="Edit" onClick={onEdit} />
          <DropdownMenuItem label="Collection history" onClick={onHistory} />
          <DropdownMenuDivider />
          <DropdownMenuItem label="Delete" variant="destructive" onClick={onDelete} />
        </DropdownMenu>
        <Switch
          label={`${source.enabled ? "Disable" : "Enable"} ${source.name}`} isLabelHidden value={source.enabled} isDisabled={update.isPending}
          onChange={(enabled) => update.mutate({ id: source.id, enabled }, { onError: showError })}
        />
      </div>
    </li>
  );
}

function History({ source }: { source?: Source }) {
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const { data, error } = useJobs({ source_id: source?.id, page, page_size: pageSize });
  if (error && !data) return <ErrorState error={error} />;
  if (!data) return <ListSkeleton rows={2} />;
  if (!data.total) return <p className="py-4 text-muted-foreground">No runs yet.</p>;
  return <><JobTable jobs={data.items} showSource={!source} /><Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} /></>;
}

export function SourcesView() {
  const url = useUrlState();
  const { data, error, refetch } = useSources();
  const { remove } = useSourceMutations();
  const collect = useCollect();
  const collecting = (useSystem().data?.active_jobs ?? 0) > 0;
  const settings = useSettings().data;
  const defaultInterval = settings?.default_interval_minutes ?? 120;
  const scheduled = settings?.collection_enabled ?? true;
  const [editing, setEditing] = useState<Source | null>(null);
  const [history, setHistory] = useState<Source | null>(null);
  const [deleting, setDeleting] = useState<Source | null>(null);
  const [deleteItems, setDeleteItems] = useState(false);
  const adding = url.get("add") === "1";
  const enabled = data?.filter((s) => s.enabled).length ?? 0;

  return (
    <>
      <PageHeader title="Sources" description={data ? scheduled ? `${enabled} of ${plural(data.length, "source")} collecting on a schedule` : `${plural(data.length, "source")}, collecting only when you ask` : "Where your library comes from"}>
        <Button label={collecting ? "Collecting" : "Collect all"} isDisabled={collecting || collect.isPending || !enabled} onClick={() => collect.mutate(undefined)} />
        <Button variant="primary" label="Add source" onClick={() => url.set({ add: 1 })} />
      </PageHeader>
      {error && !data ? <ErrorState error={error} onRetry={() => refetch()} />
      : !data ? <ListSkeleton rows={4} />
      : data.length === 0 ? (
        <EmptyState title="No sources" action={<Button variant="primary" label="Add source" onClick={() => url.set({ add: 1 })} />}>
          Add a feed, a GitHub search, a Hacker News list or arXiv categories to start building your library.
        </EmptyState>
      ) : (
        <Card padding={0}><ul>
          {data.map((source) => (
            <SourceRow
              key={source.id} source={source} onEdit={() => setEditing(source)} onHistory={() => setHistory(source)}
              onDelete={() => { setDeleteItems(false); setDeleting(source); }}
            />
          ))}
        </ul></Card>
      )}
      <Section title="Collection history" description="Known items were already in your library, so they were not stored twice" className="mt-12"><History /></Section>

      {(adding || editing) && (
        <SourceDialog key={editing?.id ?? "new"} source={editing ?? undefined} defaultInterval={defaultInterval} onClose={() => { setEditing(null); if (adding) url.set({ add: null }); }} />
      )}
      <Dialog isOpen={history !== null} onOpenChange={(open) => !open && setHistory(null)} width={680} maxHeight="85dvh" padding={5}>
        <DialogHeader title={history?.name ?? ""} subtitle="Collection history" onOpenChange={() => setHistory(null)} />
        <div className="pt-4">{history && <History source={history} />}</div>
      </Dialog>
      <ConfirmDialog
        open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)} title={`Delete “${deleting?.name}”?`}
        description="Siftline stops collecting from it. Items it already collected stay in your library unless you choose otherwise."
        action="Delete source" onConfirm={() => deleting && remove.mutate({ id: deleting.id, deleteItems })}
      >
        {deleting && deleting.item_count > 0 && (
          <CheckboxInput
            label={`Also delete its ${plural(deleting.item_count, "item")}`} description="Saved items and items with notes are kept"
            value={deleteItems} onChange={setDeleteItems}
          />
        )}
      </ConfirmDialog>
    </>
  );
}
