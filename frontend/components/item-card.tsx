"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { cn } from "cn";
import { ArrowUpRightIcon, BookmarkIcon } from "lucide-react";
import Link from "next/link";
import { ViewTransition } from "react";

import { ScoreSquares } from "@/components/squares";
import { useRowMotion } from "@/hooks/use-motion";
import { useToggleSaved } from "@/hooks/use-siftline";
import { CONTENT_LABELS, dayHeading, formatDate, itemFacts, plural, relativeTime, safeHref } from "@/lib/format";
import type { ContentType, Item, SearchHit, TextPart } from "@/types/api";

export function Highlight({ parts }: { parts: TextPart[] }) {
  return parts.map((part, i) =>
    part.match ? <mark key={i} className="bg-chart-4 text-foreground">{part.text}</mark> : part.text,
  );
}

export function SaveButton({ item, showLabel = false }: { item: Pick<Item, "id" | "saved" | "title">; showLabel?: boolean }) {
  const toggle = useToggleSaved();
  const label = `${item.saved ? "Remove from saved" : "Save"}: ${item.title}`;
  const icon = (
    <BookmarkIcon
      aria-hidden strokeWidth={1.75}
      className={cn("size-4 fill-transparent transition-[fill] duration-150", item.saved && "fill-current", item.saved && toggle.isSuccess && "just-saved")}
    />
  );
  return (
    <Button
      variant={showLabel ? "secondary" : "ghost"} label={label} icon={icon} isIconOnly={!showLabel}
      aria-pressed={item.saved} isDisabled={toggle.isPending} onClick={() => toggle.mutate(item)}
    >
      {showLabel && (item.saved ? "Saved" : "Save")}
    </Button>
  );
}

export function OpenOriginal({ item }: { item: Pick<Item, "url" | "title"> }) {
  return (
    <IconButton
      variant="ghost" label={`Open original: ${item.title}`} icon={<Icon icon={ArrowUpRightIcon} size="sm" />}
      href={safeHref(item.url)} target="_blank" rel="noopener noreferrer"
    />
  );
}

export function TopicLinks({ topics }: { topics: Item["topics"] }) {
  return topics.map((t) => <Link key={t.slug} href={`/discover?topic=${t.slug}`} className="link relative">{t.name}</Link>);
}

/** Relevance is a model's opinion, so the label always says where it came from. */
export function Relevance({ score, className }: { score: number; className?: string }) {
  return (
    <Tooltip content="How well this matches your interests, out of 100. Scored by the AI on this computer">
      <span className={cn("relative inline-flex cursor-default items-center gap-2.5 [.paper_&]:rounded-sm [.paper_&]:bg-ink [.paper_&]:px-2 [.paper_&]:py-1", className)}>
        <ScoreSquares score={score} />
        <span className="text-sm whitespace-nowrap text-ai"><span className="figures font-semibold">{score}</span> <span>match</span></span>
        <span className="sr-only">out of 100</span>
      </span>
    </Tooltip>
  );
}

function PublishedAt({ item }: { item: Item }) {
  return (
    <time dateTime={item.published_at ?? item.collected_at} title={formatDate(item.published_at)}>
      {item.published_at ? relativeTime(item.published_at) : `Collected ${relativeTime(item.collected_at)}`}
    </time>
  );
}

const KIND_COLOUR: Record<ContentType, string> = {
  article: "bg-kind-article", paper: "bg-kind-paper", repository: "bg-kind-repository", story: "bg-kind-story",
};

/** One square of the sieve. Its colour is the kind of item, so it always stands beside the word. */
export function Grain({ kind, className }: { kind: ContentType; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 [.paper_&]:outline [.paper_&]:outline-foreground/40", KIND_COLOUR[kind], className)} />;
}

export function ItemMeta({ item }: { item: Item }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
      <Grain kind={item.content_type} />
      <span>{CONTENT_LABELS[item.content_type]}</span>
      <span className="text-foreground">{item.source_name}</span>
      <PublishedAt item={item} />
    </p>
  );
}

/** Says who wrote the text below it. Always on its own line, so it never reads as part of the sentence. */
export function AiLabel({ children = "AI summary" }: { children?: string }) {
  return <p className="mb-1 text-[0.8rem] text-ai [.paper_&]:w-fit [.paper_&]:rounded-sm [.paper_&]:bg-ai [.paper_&]:px-1.5 [.paper_&]:text-ink">{children}</p>;
}

/** Shared by a title in a list and the heading of its item, so one becomes the other when it is opened. */
export function ItemTitle({ id, children }: { id: number; children: React.ReactNode }) {
  return <ViewTransition name={`title-${id}`} share="title" default="none">{children}</ViewTransition>;
}

/** Wraps rows that carry data-row. See useRowMotion for when they move. */
export function MotionRows({ id, order, ready = true, children }: { id: string; order: string; ready?: boolean; children: React.ReactNode }) {
  const { list, ghosts } = useRowMotion(id, order, ready);
  return <div ref={list} className="relative isolate">{children}<div ref={ghosts} aria-hidden inert className="pointer-events-none" /></div>;
}

/** One row of a list: what kind it is, where it came from, what it says, and how close it is to your interests. */
export function ItemCard({ item, children }: { item: Item | SearchHit; children?: React.ReactNode }) {
  const hit = "title_parts" in item ? item : null;
  const facts = itemFacts(item);
  const preview = hit?.snippet_parts.length ? <Highlight parts={hit.snippet_parts} /> : item.short_summary ?? item.excerpt;
  const byAi = !hit?.snippet_parts.length && item.short_summary !== null;
  return (
    <article data-row={item.id} className="group relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 border-t px-4 py-4 transition-colors duration-150 first:rounded-t-xl first:border-t-0 last:rounded-b-xl hover:bg-raised/60 sm:px-5">
      <div className="self-center"><ItemMeta item={item} /></div>
      <div className="flex items-center gap-1 self-center">
        {item.relevance_score !== null && <Relevance score={item.relevance_score} className="mr-2 max-sm:mr-0 max-sm:[&_svg]:hidden" />}
        <span className="relative -my-1 -mr-2 flex"><SaveButton item={item} /><OpenOriginal item={item} /></span>
      </div>
      <div className="col-span-2 min-w-0">
        <ItemTitle id={item.id}><h3 data-title={item.id} className={cn("w-fit max-w-[68ch] text-lg leading-snug font-semibold text-pretty break-words", item.read && "text-muted-foreground")}>
          <Link href={`/item/${item.id}`} className="decoration-1 underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl group-hover:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-white">
            {hit ? <Highlight parts={hit.title_parts} /> : item.title}
          </Link>
        </h3></ItemTitle>
        {preview && (
          <div className="mt-2">
            {byAi && <AiLabel />}
            <p className="line-clamp-2 max-w-[84ch] leading-normal break-words text-soft">{preview}</p>
          </div>
        )}
        {(item.topics.length > 0 || facts.length > 0) && (
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <TopicLinks topics={item.topics} />
            {facts.length > 0 && <span>{facts.join(", ")}</span>}
          </p>
        )}
        {children && <div className="relative">{children}</div>}
      </div>
    </article>
  );
}

/** A feed. With groupBy, items are filed under the day they were published or collected. */
export function ItemList({ items, groupBy, children }: {
  items: (Item | SearchHit)[]; groupBy?: "published" | "collected"; children?: (item: Item) => React.ReactNode;
}) {
  const rows = (list: (Item | SearchHit)[]) => list.map((item) => <ItemCard key={item.id} item={item}>{children?.(item)}</ItemCard>);
  if (!groupBy) return <Card padding={0}>{rows(items)}</Card>;

  const days: { heading: string; items: (Item | SearchHit)[] }[] = [];
  for (const item of items) {
    const heading = dayHeading((groupBy === "published" && item.published_at) || item.collected_at);
    if (days.at(-1)?.heading === heading) days.at(-1)!.items.push(item);
    else days.push({ heading, items: [item] });
  }
  return (
    <div className="space-y-8">
      {days.map((day) => (
        <section key={day.heading}>
          <h2 className="sticky top-14 z-10 flex items-baseline justify-between gap-3 bg-background py-3 sm:justify-start">
            <span className="display text-[1.35rem] leading-none whitespace-nowrap ">{day.heading}</span>
            <span className="text-sm text-muted-foreground">{plural(day.items.length, "item")}<span className="max-sm:hidden"> on this page</span></span>
          </h2>
          <Card padding={0}>{rows(day.items)}</Card>
        </section>
      ))}
    </div>
  );
}
