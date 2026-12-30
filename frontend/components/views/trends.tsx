"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { cn } from "cn";
import Link from "next/link";

import { ChartPanel, DailyBars, PeriodComparison, RankBars, SmallMultiple } from "@/components/charts";
import { Picker, Segmented } from "@/components/filters";
import { AiLabel } from "@/components/item-card";
import { EmptyState, ErrorState, PageHeader, PanelSkeleton, Section } from "@/components/states";
import { useAiStatus, useInterpretation, useSources, useTopics, useTrends } from "@/hooks/use-siftline";
import { useUrlState } from "@/hooks/use-url-state";
import { formatDay, formatNumber, plural } from "@/lib/format";

const RANGES = ["7", "14", "30", "90"].map((value) => ({ value, label: `${value} days` }));

export function TrendsView() {
  const url = useUrlState();
  const days = url.get("days") || "30";
  const params = { days, source_id: url.get("source"), topic: url.get("topic") };
  const { data, error, refetch, isPlaceholderData } = useTrends(params);
  const sources = useSources().data ?? [];
  const topics = (useTopics().data ?? []).filter((t) => t.count > 0 || t.slug === url.get("topic"));
  const ai = useAiStatus().data;
  const interpretation = useInterpretation();
  const view = JSON.stringify(params);
  const reading = interpretation.data && JSON.stringify(interpretation.variables) === view ? interpretation.data : null;

  const filters = (
    <div className="mb-8 flex flex-wrap items-center gap-2">
      <Segmented label="Time range" value={days} options={RANGES} onChange={(next) => url.set({ days: next === "30" ? null : next })} />
      <Picker label="Source" value={url.get("source")} onChange={(source) => url.set({ source })} options={[{ value: "", label: "All sources" }, ...sources.map((s) => ({ value: String(s.id), label: s.name }))]} />
      <Picker label="Topic" value={url.get("topic")} onChange={(topic) => url.set({ topic })} options={[{ value: "", label: "All topics" }, ...topics.map((t) => ({ value: t.slug, label: t.name }))]} />
    </div>
  );
  const header = <PageHeader title="Trends" description="Counted from the items in your library. Siftline measures what happened and does not predict what comes next." />;

  if (error && !data) return <>{header}<ErrorState error={error} onRetry={() => refetch()} /></>;
  if (!data) return <>{header}<div className="grid gap-5"><PanelSkeleton height={320} /><PanelSkeleton height={256} /></div></>;

  const pointMax = Math.max(...data.timeline.series.flatMap((s) => s.points), 1);
  // Until a full earlier period has been collected there is nothing fair to compare with.
  const compare = data.window.comparison_reliable;
  const since = data.window.oldest_collected_at?.slice(0, 10);
  const columns = (name: string) => [name, "Items", ...(compare ? [`Previous ${days} days`] : [])];
  const row = (name: string, count: number, previous = 0) => [name, count, ...(compare ? [previous] : [])];

  return (
    <>
      {header}
      {filters}
      {data.window.note && <p className="-mt-4 mb-10 max-w-[75ch] text-sm text-muted-foreground">{data.window.note}</p>}
      {data.total === 0 && data.previous_total === 0 ? (
        <EmptyState title="No activity to measure">Try a longer period, or clear a filter.</EmptyState>
      ) : (
        <div className={cn("grid items-start gap-x-6 gap-y-12 transition-opacity lg:grid-cols-2", isPlaceholderData && "opacity-60")}>
          <ChartPanel
            className="lg:col-span-2" title={`${plural(data.total, "item")} published in the last ${days} days`}
            description={compare && `${formatNumber(data.previous_total)} in the ${days} days before`}
            head={columns("Day")}
            rows={data.published.map((d, i) => row(formatDay(d.date), d.count, data.published_previous[i]?.count))}
          >
            <PeriodComparison current={data.published} previous={compare ? data.published_previous : undefined} since={since} />
          </ChartPanel>

          <Section
            className="lg:col-span-2" title="AI interpretation"
            description="A local model’s reading of the numbers on this page. Optional, and separate from the measurements."
            action={
              <Button label={reading ? "Read again" : "Interpret"} isDisabled={ai?.state !== "ready" || data.total < 5} isLoading={interpretation.isPending} onClick={() => interpretation.mutate(params)} />
            }
          >
            <Card padding={5}>{reading ? (
              <div className="max-w-[70ch] leading-relaxed">
                <AiLabel>Written by the local AI</AiLabel>
                <p>{reading.text}</p>
                {reading.caveat && <p className="mt-2 text-muted-foreground">Limitation: {reading.caveat}</p>}
                <p className="mt-2 text-sm text-muted-foreground">Model: {reading.model}</p>
              </div>
            ) : <p className="text-sm text-muted-foreground">{ai && ai.state !== "ready" ? ai.message : interpretation.isPending ? "This usually takes 15 to 30 seconds." : "Not generated for this view."}</p>}</Card>
          </Section>

          <div className="grid gap-12">
          <ChartPanel
            title="Most frequent topics" description={compare && "Off-white is this period, green is the one before"}
            head={columns("Topic")} rows={data.topics.map((t) => row(t.name, t.count, t.previous))}
          >
            {data.topics.length === 0 ? <p className="text-muted-foreground">No topics matched in this view.</p> : (
              <RankBars id="topics" compare={compare} rows={data.topics.filter((t) => compare || t.count > 0).slice(0, 10).map((t) => ({ key: t.slug, label: t.name, count: t.count, previous: t.previous }))}>
                {(topic, className) => <button type="button" onClick={() => url.set({ topic: topic.key })} className={className}>{topic.label}</button>}
              </RankBars>
            )}
          </ChartPanel>

          <Section title={compare ? "Emerging keywords" : "Frequent keywords"} description={compare ? "On at least two items, and more often than in the period before" : "On at least two items"}>
            {data.keywords.length === 0 ? <p className="text-muted-foreground">{compare ? "No keyword has risen in this view." : "No keyword appears on two items in this view."}</p> : (
              <Card padding={5}><table className="w-full">
                <thead className="text-left text-sm text-muted-foreground"><tr className="border-b"><th className="pb-2 font-medium">Keyword</th>{compare && <th className="pb-2 text-right font-medium">Before</th>}<th className="pb-2 text-right font-medium">{compare ? "Now" : "Items"}</th></tr></thead>
                <tbody className="divide-y">
                  {data.keywords.slice(0, 12).map((k) => (
                    <tr key={k.keyword}>
                      <td className="py-2"><Link href={`/search?q=${encodeURIComponent(`"${k.keyword}"`)}`} className="underline-offset-4 hover:underline">{k.keyword}</Link></td>
                      {compare && <td className="figures py-2 text-right text-muted-foreground">{k.previous}</td>}
                      <td className="figures py-2 text-right">{k.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table></Card>
            )}
          </Section>
          </div>

          <div className="grid gap-12">
          <ChartPanel
            title="Topic activity over time" description="Items per day for the leading topics, on one shared scale"
            head={["Day", ...data.timeline.series.map((s) => s.name)]}
            rows={data.timeline.dates.map((d, i) => [formatDay(d), ...data.timeline.series.map((s) => s.points[i])])}
          >
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {data.timeline.series.map((series) => (
                <figure key={series.slug} className="min-w-0">
                  <figcaption className="mb-1 flex justify-between">{series.name}<span className="figures text-sm font-normal text-muted-foreground">peak {Math.max(...series.points)}</span></figcaption>
                  <SmallMultiple dates={data.timeline.dates} points={series.points} max={pointMax} name={series.name} />
                </figure>
              ))}
            </div>
          </ChartPanel>

            <ChartPanel title="Most active sources" description="Items published in this period" head={columns("Source")} rows={data.sources.map((s) => row(s.name, s.count, s.previous))}>
              <RankBars id="sources" compare={compare} rows={data.sources.filter((s) => compare || s.count > 0).slice(0, 8).map((r) => ({ key: `${r.source_id}-${r.name}`, label: r.name, count: r.count, previous: r.previous }))}>
                {(source, className) => <span className={className}>{source.label}</span>}
              </RankBars>
            </ChartPanel>
            <ChartPanel title="Collection volume" description="Items added by Siftline per day (UTC)" head={["Day", "Items"]} rows={data.collected.map((d) => [formatDay(d.date), d.count])}>
              <DailyBars data={data.collected} name="items collected" since={since} height={200} />
            </ChartPanel>
          </div>
        </div>
      )}
    </>
  );
}
