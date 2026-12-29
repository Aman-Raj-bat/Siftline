"use client";

import { Button } from "@astryxdesign/core/Button";
import { DateInput, type DateInputProps } from "@astryxdesign/core/DateInput";
import { Pagination as Pages } from "@astryxdesign/core/Pagination";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";

import { useSources, useTopics } from "@/hooks/use-siftline";
import type { useUrlState } from "@/hooks/use-url-state";
import type { Params } from "@/lib/api";
import { CONTENT_LABELS, daysAgo, formatNumber } from "@/lib/format";

export interface Option {
  value: string;
  label: string;
}

/** A labelled dropdown. An empty value means "no filter" and is shown as the first option. */
export function Picker({ label, value, options, onChange, width, showLabel = false }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void; width?: string; showLabel?: boolean;
}) {
  return (
    <Selector
      label={label} isLabelHidden={!showLabel} width={width} value={value || NONE} onChange={(next: string) => onChange(next === NONE ? "" : next)}
      options={options.map((option) => ({ value: option.value || NONE, label: option.label }))}
    />
  );
}
const NONE = "none";

export function Segmented({ label, value, options, onChange }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void;
}) {
  return (
    <SegmentedControl label={label} value={value} onChange={onChange}>
      {options.map((option) => <SegmentedControlItem key={option.value} value={option.value} label={option.label} />)}
    </SegmentedControl>
  );
}

const asDate = (text: string) => (/^\d{4}-\d{2}-\d{2}$/.test(text) ? text as DateInputProps["value"] : undefined);

type UrlState = ReturnType<typeof useUrlState>;

const DATES: Option[] = [
  { value: "", label: "Any date" },
  { value: "1", label: "Last 24 hours" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "custom", label: "Choose dates" },
];

/** Turns the shared URL filters into API parameters. */
export function filterParams(url: Pick<UrlState, "get" | "page">): Params {
  const date = url.get("date");
  const custom = date === "custom";
  return {
    source_id: url.get("source"),
    topic: url.get("topic"),
    content_type: url.get("type"),
    date_from: custom ? url.get("from") : Number(date) > 0 ? daysAgo(Number(date)) : "",
    date_to: custom ? url.get("to") : "",
    page: url.page,
  };
}

const FILTER_KEYS = ["source", "topic", "type", "date", "from", "to"];

export function ContentFilters({ url, children }: { url: UrlState; children?: React.ReactNode }) {
  const sources = useSources().data ?? [];
  const topics = (useTopics().data ?? []).filter((t) => t.count > 0 || t.slug === url.get("topic"));
  const active = FILTER_KEYS.some((key) => url.get(key));
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      <Picker
        label="Source" value={url.get("source")} onChange={(source) => url.set({ source })}
        options={[{ value: "", label: "All sources" }, ...sources.map((s) => ({ value: String(s.id), label: s.name }))]}
      />
      <Picker
        label="Topic" value={url.get("topic")} onChange={(topic) => url.set({ topic })}
        options={[{ value: "", label: "All topics" }, ...topics.map((t) => ({ value: t.slug, label: `${t.name} (${formatNumber(t.count)})` }))]}
      />
      <Picker
        label="Content type" value={url.get("type")} onChange={(type) => url.set({ type })}
        options={[{ value: "", label: "All types" }, ...Object.entries(CONTENT_LABELS).map(([value, label]) => ({ value, label }))]}
      />
      <Picker
        label="Date" value={url.get("date")} options={DATES}
        onChange={(date) => url.set(date === "custom" ? { date, from: daysAgo(14), to: daysAgo(0) } : { date, from: null, to: null })}
      />
      {url.get("date") === "custom" && (
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <DateInput label="From date" isLabelHidden width={170} format="date" value={asDate(url.get("from"))} max={asDate(url.get("to"))} onChange={(from) => url.set({ from: from ?? null })} />
          to
          <DateInput label="To date" isLabelHidden width={170} format="date" value={asDate(url.get("to"))} min={asDate(url.get("from"))} onChange={(to) => url.set({ to: to ?? null })} />
        </span>
      )}
      {active && (
        <Button variant="ghost" label="Clear filters" onClick={() => url.set(Object.fromEntries(FILTER_KEYS.map((key) => [key, null])))} />
      )}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}

export function Pagination({ page, total, pageSize, onChange }: {
  page: number; total: number; pageSize: number; onChange: (page: number) => void;
}) {
  if (total <= pageSize) return null;
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground">
      <span className="figures">
        {formatNumber((page - 1) * pageSize + 1)} to {formatNumber(Math.min(page * pageSize, total))} of {formatNumber(total)}
      </span>
      <Pages label="Pages" page={page} totalItems={total} pageSize={pageSize} onChange={onChange} />
    </div>
  );
}
