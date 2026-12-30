"use client";

import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import Link from "next/link";
import { useState } from "react";

import { Segmented } from "@/components/filters";
import { AiLabel, ItemCard, ItemList, ItemMeta, ItemTitle, MotionRows, OpenOriginal, Relevance, SaveButton, TopicLinks } from "@/components/item-card";
import { Sieve } from "@/components/sieve";
import { EmptyState, ErrorState, ListSkeleton, PanelSkeleton, Section } from "@/components/states";
import { useAiStatus, useCollect, useDashboard, useQueueAnalysis, useSystem } from "@/hooks/use-siftline";
import { useRemembered } from "@/hooks/use-url-state";
import { formatNumber } from "@/lib/format";
import type { Dashboard, Item } from "@/types/api";

const RANGES = [{ value: "1", label: "24 hours" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }];
const PERIOD: Record<string, string> = { "1": "last 24 hours", "7": "last 7 days", "30": "last 30 days" };

/** For someone who has just opened Siftline. Once closed it stays closed. */
function Introduction() {
  const [closed, close] = useRemembered("siftline.intro");
  if (closed) return null;
  return (
    <div className="mb-8">
      <Banner
        status="info" isDismissable onDismiss={() => close("closed")} dismissLabel="Close this introduction"
        title="New here?"
        description="Siftline collects new articles, papers, code and discussions from sources you choose. An AI on this computer reads them and puts the ones closest to your interests first."
        endContent={<Button size="sm" href="/about" label="See how it works" />}
      />
    </div>
  );
}

/** The item with the highest score, on the one bright surface of the page. */
function LeadItem({ item }: { item: Item }) {
  return (
    <article className="paper flex h-full flex-col rounded-xl p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <ItemMeta item={item} />
        {item.relevance_score !== null && <Relevance score={item.relevance_score} />}
      </div>
      <ItemTitle id={item.id}><h3 data-title={item.id} className="display mt-5 w-fit max-w-[30ch] text-[clamp(1.6rem,2.6vw,2.125rem)] leading-[1.15] text-pretty break-words">
        <Link href={`/item/${item.id}`} className="decoration-2 underline-offset-4 hover:underline">{item.title}</Link>
      </h3></ItemTitle>
      {item.short_summary && (
        <div className="mt-5 max-w-[62ch]">
          <AiLabel />
          <p className="mt-2 text-lg leading-relaxed text-soft">{item.short_summary}</p>
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-5 gap-y-3 pt-6 text-sm text-muted-foreground">
        <span className="flex flex-wrap gap-x-4 gap-y-1"><TopicLinks topics={item.topics} /></span>
        <span className="-mr-2 flex"><SaveButton item={item} /><OpenOriginal item={item} /></span>
      </div>
    </article>
  );
}

function NothingScored() {
  const ai = useAiStatus().data;
  const analyse = useQueueAnalysis();
  const ready = ai?.state === "ready";
  return (
    <Card padding={6}>
      <h2 className="display text-xl leading-7">Nothing from this period has a score yet</h2>
      <p className="mt-2 max-w-[62ch] text-muted-foreground">{ready ? "The local AI scores items as it reads them." : ai?.message}</p>
      {ready && <div className="mt-5"><Button label="Analyse 10 newest items" onClick={() => analyse.mutate(10)} isLoading={analyse.isPending} /></div>}
    </Card>
  );
}

function Topics({ topics, days }: { topics: Dashboard["trending"]; days: number }) {
  if (topics.length === 0) return null;
  const most = Math.max(...topics.map((topic) => topic.count), 1);
  return (
    <Section title="Topics" description={`Items published in the last ${days} days`} action={<Button variant="ghost" size="sm" href="/trends" label="See trends" />}>
      <Card padding={0}>
        <ul>
          {topics.map((topic) => (
            <li key={topic.slug} className="group relative border-t px-5 py-3 first:border-t-0">
              <span className="flex items-baseline justify-between gap-4">
                <Link href={`/discover?topic=${topic.slug}`} className="underline-offset-4 group-hover:underline after:absolute after:inset-0">{topic.name}</Link>
                <span className="figures text-sm text-muted-foreground">{formatNumber(topic.count)}</span>
              </span>
              <span aria-hidden className="mt-2 block h-1 bg-chart-5"><span className="block h-1 bg-chart-3" style={{ width: `${(topic.count / most) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
      </Card>
    </Section>
  );
}

/** What the collector did, in one line for anyone who wants to check. */
function StatusLine({ pipeline }: { pipeline: Dashboard["pipeline"] }) {
  const count = (key: string) => formatNumber(pipeline.find((stage) => stage.key === key)?.count ?? 0);
  return (
    <p className="mt-4 text-sm">
      <Link href="/sources" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
        {count("fetched")} fetched, {count("unique")} new, {count("tagged")} matched to topics, {count("analysed")} read by the AI
      </Link>
    </p>
  );
}

export function OverviewView() {
  const [range, setRange] = useState("7");
  const days = Number(range);
  const { data, error, refetch, isPlaceholderData } = useDashboard(days);
  const collect = useCollect();
  const collecting = (useSystem().data?.active_jobs ?? 0) > 0;

  if (error && !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!data) return <div className="space-y-8"><PanelSkeleton height={320} /><ListSkeleton rows={4} /></div>;

  const empty = data.stats.total_items === 0;
  const collectButton = (
    <Button variant="primary" label={collecting ? "Collecting" : "Collect now"} onClick={() => collect.mutate(undefined)} isLoading={collect.isPending} isDisabled={collecting} />
  );
  if (empty) {
    return (
      <>
        <h1 className="sr-only">Overview</h1>
        <Introduction />
        <EmptyState title={collecting ? "Collecting your first items" : "Your library is empty"} action={collectButton}>
          {collecting ? "This usually takes under a minute. Items appear here as each source finishes." : "Siftline comes with a starting set of sources. Collect from them now, or change them first."}
        </EmptyState>
      </>
    );
  }

  const [lead, ...rest] = data.top;
  const shown = new Set(data.top.map((item) => item.id));
  return (
    <>
      <Introduction />
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
        <h1 className="display text-3xl leading-tight">Worth reading from the {PERIOD[range]}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Period" value={range} options={RANGES} onChange={setRange} />
          {collectButton}
        </div>
      </header>
      <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {lead ? <LeadItem item={lead} /> : <NothingScored />}
        <Sieve key={range} kinds={data.kinds} className="h-full" />
      </div>
      {rest.length > 0 && (
        <Section title="Also close to your interests" className="mt-12" action={<Button variant="ghost" size="sm" href="/settings" label="Edit interests" />}>
          <Card padding={0}><MotionRows id="overview" order={range} ready={!isPlaceholderData}>{rest.map((item) => <ItemCard key={item.id} item={item} />)}</MotionRows></Card>
        </Section>
      )}
      <div className="mt-12 grid items-start gap-x-6 gap-y-12 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Section title="Latest items" action={<Button variant="ghost" size="sm" href="/discover?sort=newest" label="See all items" />}>
          <ItemList items={data.latest.filter((item) => !shown.has(item.id)).slice(0, 8)} />
          <StatusLine pipeline={data.pipeline} />
        </Section>
        <Topics topics={data.trending} days={Math.max(days, 7)} />
      </div>
    </>
  );
}
