"use client";

import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState } from "react";

import { Picker } from "@/components/filters";
import { toast } from "@/components/toast";
import { useSourceMutations } from "@/hooks/use-siftline";
import { api, ApiError } from "@/lib/api";
import { formatInterval, plural, SOURCE_LABELS } from "@/lib/format";
import type { Source, SourceType } from "@/types/api";

const INTERVALS = [15, 30, 60, 120, 240, 360, 720, 1440, 10080];
const MIN_INTERVAL: Record<SourceType, number> = { rss: 15, hackernews: 15, github: 30, arxiv: 60 };
const DEFAULTS: Record<SourceType, Record<string, string>> = {
  rss: { limit: "50" },
  github: { window_days: "14", min_stars: "50", language: "", topic: "", limit: "50" },
  hackernews: { list: "top", limit: "60" },
  arxiv: { categories: "cs.AI, cs.CL", limit: "50" },
};

function toConfig(type: SourceType, form: Record<string, string>): Record<string, unknown> {
  const { limit, categories, window_days, min_stars, ...rest } = form;
  if (type === "arxiv") return { categories: categories.split(/[\s,]+/).filter(Boolean), limit: Number(limit) };
  if (type === "github") return { ...rest, window_days: Number(window_days), min_stars: Number(min_stars), limit: Number(limit) };
  return { ...rest, limit: Number(limit) };
}

const fromConfig = (config: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(config).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v ?? "")]));

/** Add or edit a source. Mount it with a key per source so it always starts from fresh values. */
export function SourceDialog({ source, defaultInterval, onClose }: { source?: Source; defaultInterval: number; onClose: () => void }) {
  const { create, update } = useSourceMutations();
  const [type, setType] = useState<SourceType>(source?.type ?? "rss");
  const [name, setName] = useState(source?.name ?? "");
  const [url, setUrl] = useState(source?.type === "rss" ? source.url : "");
  const [form, setForm] = useState({ ...DEFAULTS[type], ...(source ? fromConfig(source.config) : {}) });
  const [interval, setInterval] = useState(String(source?.interval_minutes ?? Math.max(defaultInterval, MIN_INTERVAL[type])));
  const [check, setCheck] = useState<{ state: "idle" | "busy" | "ok"; text: string }>({ state: "idle", text: "" });
  const [suggestedName, setSuggestedName] = useState("");
  const [error, setError] = useState("");
  const pending = create.isPending || update.isPending;
  const set = (key: string) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const number = (key: string, label: string, min: number, max?: number) => (
    <NumberInput label={label} isRequired min={min} max={max} value={form[key] === "" ? null : Number(form[key])} onChange={(value) => set(key)(value === null || value === undefined ? "" : String(value))} />
  );
  const intervals = [...new Set([...INTERVALS, Number(interval)])].filter((m) => m >= MIN_INTERVAL[type]).sort((a, b) => a - b);

  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");

  const checkFeed = async () => {
    setError("");
    setCheck({ state: "busy", text: "" });
    try {
      const info = await api.post<{ url: string; title: string; entries: number }>("/sources/check-feed", { body: { url } });
      setUrl(info.url);
      // Fill in the feed's own title, but never replace a name the user typed.
      if (!name.trim() || name === suggestedName) {
        setName(info.title);
        setSuggestedName(info.title);
      }
      setCheck({ state: "ok", text: `Found “${info.title || "untitled feed"}” with ${plural(info.entries, "entry", "entries")}` });
    } catch (e) {
      setCheck({ state: "idle", text: "" });
      fail(e);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    const missing = [
      !name.trim() && "Give the source a name.",
      type === "rss" && !url.trim() && "Add the feed address.",
      type === "arxiv" && !form.categories.trim() && "Add at least one category.",
      type === "github" && !(form.window_days && form.min_stars) && "Fill in the days and the minimum stars.",
      !form.limit && "Say how many items to collect per run.",
    ].find(Boolean);
    if (missing) return setError(missing);
    const body = { name, url: type === "rss" ? url : "", config: toConfig(type, form), interval_minutes: Number(interval) };
    const options = {
      onError: fail,
      onSuccess: () => {
        toast.success(source ? "Source updated" : "Source added. It will be collected within a minute.");
        onClose();
      },
    };
    if (source) update.mutate({ id: source.id, ...body }, options);
    else create.mutate({ ...body, type, enabled: true }, options);
  };

  return (
    <Dialog isOpen onOpenChange={(open) => !open && onClose()} purpose="form" width={520} maxHeight="90dvh" padding={5}>
      <DialogHeader title={source ? "Edit source" : "Add a source"} subtitle={source ? "Changes apply from the next collection" : "Siftline will collect from it on a schedule"} onOpenChange={onClose} />
      <form onSubmit={submit} className="grid gap-4 pt-4">
        {!source && (
          <Picker
            label="Source type" showLabel value={type} width="100%"
            options={Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label }))}
            onChange={(value) => {
              const next = value as SourceType;
              setType(next);
              setForm({ ...DEFAULTS[next] });
              setInterval(String(Math.max(defaultInterval, MIN_INTERVAL[next])));
              setError("");
            }}
          />
        )}
        {type === "rss" && (
          <div>
            <div className="flex items-end gap-2">
              <TextInput
                label="Feed address" type="url" width="100%" isRequired value={url} placeholder="https://example.com/feed.xml"
                description="A feed, or a page that links to one" onChange={(value) => { setUrl(value); setCheck({ state: "idle", text: "" }); }}
              />
              <div className="shrink-0"><Button label="Test" isDisabled={!url} isLoading={check.state === "busy"} onClick={checkFeed} /></div>
            </div>
            {check.state === "ok" && <p role="status" className="mt-2 text-sm text-positive">{check.text}</p>}
          </div>
        )}
        <TextInput label="Name" isRequired value={name} onChange={setName} placeholder={type === "rss" ? "Shown on every item" : `For example: ${SOURCE_LABELS[type]}, weekly`} />
        {type === "github" && (
          <div className="grid items-end gap-4 sm:grid-cols-2">
            {number("window_days", "Created in the last (days)", 1, 365)}
            {number("min_stars", "Minimum stars", 0)}
            <TextInput label="Language" isOptional value={form.language} onChange={set("language")} placeholder="Python" />
            <TextInput label="Topic" isOptional value={form.topic} onChange={set("topic")} placeholder="ai-agents" />
          </div>
        )}
        {type === "hackernews" && (
          <Picker label="Story list" showLabel value={form.list} onChange={set("list")} width="100%" options={[{ value: "top", label: "Top stories" }, { value: "new", label: "New stories" }, { value: "best", label: "Best stories" }]} />
        )}
        {type === "arxiv" && (
          <TextInput label="Categories" isRequired description="Separate with commas. Common ones: cs.AI, cs.CL, cs.LG, cs.CV, cs.SE, cs.CR, stat.ML" value={form.categories} onChange={set("categories")} />
        )}
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Picker label="Collect" showLabel value={interval} onChange={setInterval} width="100%" options={intervals.map((m) => ({ value: String(m), label: formatInterval(m) }))} />
          {number("limit", "Items per run", 1, type === "rss" || type === "hackernews" ? 200 : 100)}
        </div>
        {error && <div role="alert"><Banner status="error" title={error} /></div>}
        <div className="flex justify-end gap-2 pt-2">
          <Button label="Cancel" onClick={onClose} />
          <Button type="submit" variant="primary" isLoading={pending} label={source ? "Save changes" : "Add source"} />
        </div>
      </form>
    </Dialog>
  );
}
