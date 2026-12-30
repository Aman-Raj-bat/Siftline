"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Switch } from "@astryxdesign/core/Switch";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Picker } from "@/components/filters";
import { DownloadLink } from "@/components/download-link";
import { ErrorState, ListSkeleton, PageHeader } from "@/components/states";
import { toast } from "@/components/toast";
import { showError, useAiStatus, useQueueAnalysis, useRefresh, useSaveSettings, useSettings, useSystem } from "@/hooks/use-siftline";
import { api, API_URL } from "@/lib/api";
import { formatBytes, formatInterval, formatNumber, plural, relativeTime } from "@/lib/format";
import type { AiStatus, AppSettings, SystemStatus } from "@/types/api";

const minutes = (values: number[], current: number) =>
  [...new Set([...values, current])].sort((a, b) => a - b).map((m) => ({ value: String(m), label: formatInterval(m) }));

/** The name of the section stays in view on the left while its settings scroll past. */
function Panel({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="grid gap-x-12 gap-y-4 py-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <h2 id={`${id}-title`} className="display text-xl leading-7">{title}</h2>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
      </div>
      <Card padding={5}>{children}</Card>
    </section>
  );
}

function Row({ label, hint, htmlFor, children }: { label: string; hint?: React.ReactNode; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2.5 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-60">
        <label htmlFor={htmlFor}>{label}</label>
        {hint && <p className="mt-0.5 max-w-[56ch] text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

const Command = ({ children }: { children: string }) => <code className="rounded-md bg-raised px-2 py-1 font-mono text-xs text-foreground">{children}</code>;

/** Whether the local model can be used, and what to do when it cannot. */
function AiState({ ai }: { ai: AiStatus }) {
  const analyse = useQueueAnalysis();
  const refresh = useRefresh();
  const stop = useMutation({ mutationFn: () => api.delete("/ai/queue"), onSuccess: () => refresh(["ai", "item"]), onError: showError });
  const waiting = ai.queue.queued + ai.queue.processing;
  return (
    <div className="mb-4 border-b pb-5">
      <p>{ai.message}</p>
      {ai.state === "offline" && (
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Install Ollama from <a className="link text-foreground" href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">ollama.com/download</a> if you have not already.</li>
          <li>Open Ollama from the Start menu, or run <Command>ollama serve</Command></li>
          <li>The first time, download the model with <Command>{`ollama pull ${ai.primary_model}`}</Command></li>
        </ol>
      )}
      {ai.state === "model_missing" && <p className="mt-2 text-sm"><Command>{`ollama pull ${ai.primary_model}`}</Command></p>}
      <p className="mt-1 text-sm text-muted-foreground">
        {plural(ai.queue.completed, "item")} analysed, {formatNumber(ai.queue.pending)} still to do{waiting > 0 && `, ${formatNumber(waiting)} in progress`}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button label="Analyse 10 newest" isDisabled={ai.state !== "ready"} isLoading={analyse.isPending} onClick={() => analyse.mutate(10)} />
        {ai.queue.queued > 0 && <Button variant="ghost" label="Stop after this item" onClick={() => stop.mutate()} />}
      </div>
    </div>
  );
}

const Facts = ({ rows }: { rows: [string, React.ReactNode][] }) => (
  <dl className="grid gap-x-8 sm:grid-cols-2">
    {rows.map(([label, value]) => <div key={label} className="flex justify-between gap-4 border-b py-2.5"><dt className="text-muted-foreground">{label}</dt><dd className="text-right">{value}</dd></div>)}
  </dl>
);

function Diagnostics({ ai, system }: { ai?: AiStatus; system?: SystemStatus }) {
  const refresh = useRefresh();
  const test = useMutation({
    mutationFn: () => api.post<{ ok: boolean; message: string; duration_ms: number }>("/ai/test"),
    onSuccess: (r) => {
      if (r.ok) toast.success(`${r.message} It took ${(r.duration_ms / 1000).toFixed(1)} seconds.`);
      else toast.error(r.message);
      return refresh(["ai"]);
    },
    onError: showError,
  });
  const rebuild = useMutation({
    mutationFn: () => api.post<{ message: string }>("/system/data/rebuild-index"),
    onSuccess: ({ message }) => toast.success(message),
    onError: showError,
  });
  return (
    <>
      <div className="divide-y border-y [&>*]:!py-4">
        <Row label="Test the model" hint="Asks the model one short question."><Button label="Test" isDisabled={ai?.state !== "ready"} isLoading={test.isPending} onClick={() => test.mutate()} /></Row>
        <Row label="Rebuild search index" hint="Only needed if search results look wrong."><Button label="Rebuild" isLoading={rebuild.isPending} onClick={() => rebuild.mutate()} /></Row>
      </div>
      <h3 className="mt-8 mb-1 font-semibold">About this installation</h3>
      <Facts
        rows={[
          ...(ai ? [
            ["Ollama", ai.version ?? "Not running"],
            ["Loaded model", ai.loaded.length ? ai.loaded.map((m) => `${m.name}, ${formatBytes(m.size_bytes)}, ${m.gpu_percent}% on the GPU`).join("; ") : "None"],
            ["Failed analyses", formatNumber(ai.queue.failed)],
            ["Headline only, not analysed", formatNumber(ai.queue.skipped)],
          ] as [string, string][] : []),
          ...(system ? [
            ["Version", `Siftline ${system.version}`],
            ["Library", plural(system.items, "item")],
            ["Database", `${system.database === "sqlite" ? "SQLite" : system.database}, ${formatBytes(system.database_bytes)}`],
            ["Search engine", system.search_engine === "fts5" ? "SQLite FTS5" : "Basic matching"],
            ["Scheduler", system.scheduler_running ? "Running" : "Stopped"],
            ["Next collection", system.next_collection_at ? relativeTime(system.next_collection_at) : "Not scheduled"],
          ] as [string, string][] : []),
        ]}
      />
      <p className="mt-5"><a href={`${API_URL}/docs`} target="_blank" rel="noopener noreferrer" className="link">API documentation</a></p>
    </>
  );
}

/** Plain fields where a list of suggestions or an existing heading is the label, which the ready-made ones cannot do. */
const FIELD = "h-10 w-full rounded-md border border-input bg-background px-3 outline-white focus-visible:outline-2";

function SettingsForm({ settings, ai, system, advanced, onAdvanced }: {
  settings: AppSettings; ai?: AiStatus; system?: SystemStatus; advanced: boolean; onAdvanced: (open: boolean) => void;
}) {
  const save = useSaveSettings();
  const [draft, setDraft] = useState(settings);
  const changes = Object.fromEntries(Object.entries(draft).filter(([k, v]) => v !== settings[k as keyof AppSettings])) as Partial<AppSettings>;
  const dirty = Object.keys(changes).length > 0;
  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const toggle = (key: "ai_enabled" | "ai_auto_analyse" | "collection_enabled", label: string, description: string) => (
    <div className="py-4 first:pt-0 last:pb-0">
      <Switch label={label} description={description} labelPosition="start" labelSpacing="spread" width="100%" value={draft[key]} onChange={(on) => set(key, on)} />
    </div>
  );
  const model = (key: "ai_model" | "ai_fallback_model") => {
    const missing = ai?.version && !ai.models.some((m) => m.name === draft[key]);
    return (
      <div className="w-full sm:w-60">
        <input id={key} list="installed-models" className={FIELD} value={draft[key]} onChange={(e) => set(key, e.target.value)} />
        {missing && <p className="mt-1 text-xs text-warning">Not installed</p>}
      </div>
    );
  };
  const details = useRef<HTMLDetailsElement>(null);

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); save.mutate(changes); }}
      // A mistake inside the closed section would otherwise block saving without saying why.
      onInvalid={(e) => { if (details.current?.contains(e.target as Node)) details.current.open = true; }}
    >
      <Panel id="your-interests" title="Your interests" description="What Siftline looks for on your behalf">
        <input id="interests" aria-labelledby="your-interests-title" aria-describedby="interests-hint" className={FIELD} maxLength={300} value={draft.interests} onChange={(e) => set("interests", e.target.value)} />
        <p id="interests-hint" className="mt-2 text-sm text-muted-foreground">
          The local AI scores each new item against these. Items that already have a score keep it until you analyse them again.
        </p>
      </Panel>
      <Panel id="local-ai" title="Local AI" description="Runs on this computer through Ollama. Nothing is sent to a cloud service.">
        {ai && <AiState ai={ai} />}
        <div className="divide-y">
          {toggle("ai_enabled", "Use local AI", "Turn off to use Siftline without summaries or written answers")}
          {toggle("ai_auto_analyse", "Analyse new items automatically", "Works through the newest items in small batches, so the computer stays usable")}
        </div>
      </Panel>
      <Panel id="collection" title="Collection">
        <div className="divide-y">
          {toggle("collection_enabled", "Collect on a schedule", "Turn off to collect only when you ask")}
          <Row label="Default interval" hint="For sources you add from now on. Change existing ones on the Sources page.">
            <Picker label="Default interval" value={String(draft.default_interval_minutes)} onChange={(v) => set("default_interval_minutes", Number(v))} options={minutes([30, 60, 120, 240, 720, 1440], draft.default_interval_minutes)} />
          </Row>
        </div>
      </Panel>
      <DataPanel />
      <details ref={details} open={advanced} onToggle={(e) => onAdvanced(e.currentTarget.open)} className="group border-t">
        <summary className="flex cursor-pointer list-none items-baseline gap-3 py-6 [&::-webkit-details-marker]:hidden">
          <h2 className="display text-xl leading-7 underline-offset-4 group-hover:underline">Advanced</h2>
          <span className="text-sm text-muted-foreground">Models, batches, search index and diagnostics</span>
          <span aria-hidden className="ml-auto text-sm text-muted-foreground"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span></span>
        </summary>
        <div className="pb-9 lg:pl-[18rem]"><Card padding={5}>
          <datalist id="installed-models">{ai?.models.map((m) => <option key={m.name} value={m.name} />)}</datalist>
          <div className="divide-y pb-4">
            <Row label="Model" htmlFor="ai_model" hint="Any model installed in Ollama. Pick from the list or type a name.">{model("ai_model")}</Row>
            <Row label="Fallback model" htmlFor="ai_fallback_model" hint="A smaller model, used if the main one is missing or fails.">{model("ai_fallback_model")}</Row>
            <Row label="Batch size and frequency" hint="With the default model, one item takes roughly 20 to 40 seconds on a 4 GB GPU.">
              <div className="flex items-center gap-2 text-sm">
                <NumberInput label="Items per batch" isLabelHidden isRequired min={1} max={50} width={96} value={draft.ai_batch_size || null} onChange={(size) => set("ai_batch_size", Number(size ?? 0))} /> items
                <Picker label="Batch frequency" value={String(draft.ai_batch_interval_minutes)} onChange={(v) => set("ai_batch_interval_minutes", Number(v))} options={minutes([5, 10, 30, 60, 240], draft.ai_batch_interval_minutes)} />
              </div>
            </Row>
          </div>
          <Diagnostics ai={ai} system={system} />
        </Card></div>
      </details>
      {dirty && (
        <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-xl border border-input bg-raised px-5 py-3">
          <span>You have unsaved changes</span>
          <span className="flex gap-2">
            <Button variant="ghost" label="Discard" onClick={() => setDraft(settings)} />
            <Button type="submit" variant="primary" label="Save changes" isLoading={save.isPending} isDisabled={!draft.ai_batch_size} />
          </span>
        </div>
      )}
    </form>
  );
}

const AGES = [{ value: "90", label: "older than 90 days" }, { value: "30", label: "older than 30 days" }, { value: "7", label: "older than 7 days" }, { value: "0", label: "of any age" }];

function DataPanel() {
  const refresh = useRefresh();
  const [age, setAge] = useState("90");
  const [confirming, setConfirming] = useState(false);
  const cleanup = useMutation({
    mutationFn: () => api.post<{ deleted: number }>("/system/data/cleanup", { body: { older_than_days: Number(age) } }),
    onSuccess: ({ deleted }) => { toast.success(deleted ? `Deleted ${plural(deleted, "item")}` : "There was nothing to delete"); return refresh(); },
    onError: showError,
  });
  return (
    <Panel id="data" title="Data">
      <div className="divide-y">
        <Row label="Export saved items" hint="Titles, links, summaries and your notes, as a JSON file.">
          <Button as={DownloadLink} label="Export" href={`${API_URL}/api/saved/export`} />
        </Row>
        <Row label="Delete old items" hint="Saved items and items with notes are always kept.">
          <div className="flex gap-2">
            <Picker label="Age" value={age} options={AGES} onChange={setAge} />
            <Button label="Delete" isLoading={cleanup.isPending} onClick={() => setConfirming(true)} />
          </div>
        </Row>
      </div>
      <ConfirmDialog
        open={confirming} onOpenChange={setConfirming} title={`Delete items ${AGES.find((a) => a.value === age)?.label}?`}
        description="Age is counted from when Siftline collected the item. Saved items and items with notes are kept. This cannot be undone."
        action="Delete items" onConfirm={() => cleanup.mutate()}
      />
    </Panel>
  );
}

export function SettingsView() {
  const settings = useSettings();
  const ai = useAiStatus().data;
  const system = useSystem().data;
  const [advanced, setAdvanced] = useState(false);
  if (settings.error && !settings.data) return <><PageHeader title="Settings" /><ErrorState error={settings.error} onRetry={() => settings.refetch()} /></>;
  return (
    <>
      <PageHeader title="Settings" description="Changes apply as soon as you save them. No restart needed." />
      <div className="max-w-[66rem]">
        {settings.data
          ? <SettingsForm key={JSON.stringify(settings.data)} settings={settings.data} ai={ai} system={system} advanced={advanced} onAdvanced={setAdvanced} />
          : <ListSkeleton rows={3} />}
      </div>
    </>
  );
}
