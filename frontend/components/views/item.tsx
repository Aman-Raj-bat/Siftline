"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { ItemMeta, ItemTitle, Relevance, SaveButton, TopicLinks } from "@/components/item-card";
import { NoteEditor } from "@/components/note-editor";
import { RichText } from "@/components/rich-text";
import { EmptyState, ErrorState, ListSkeleton, Section } from "@/components/states";
import { useAnimatedBack } from "@/hooks/use-motion";
import { useAiStatus, useAnalyse, useItem, useItemPreview, useMarkRead } from "@/hooks/use-siftline";
import { CONTENT_LABELS, formatDate, formatDateTime, itemFacts, safeHref } from "@/lib/format";
import type { ItemDetail } from "@/types/api";

function Analysis({ item }: { item: ItemDetail }) {
  const ai = useAiStatus().data;
  const analyse = useAnalyse();
  const [more, setMore] = useState(false);
  const working = item.ai_status === "queued" || item.ai_status === "processing";
  const { summary } = item;
  const ready = ai?.state === "ready";

  return (
    <section className="paper rounded-xl px-5 py-6 sm:px-8 sm:py-8">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="rounded-sm bg-ai px-2 py-0.5 text-sm font-semibold text-ink">AI summary</h2>
        {summary && <Relevance score={summary.relevance_score} />}
      </div>
      {working && (
        <p role="status" className="mb-4 text-muted-foreground">
          {item.ai_status === "queued" ? "Waiting for the local model" : "The local model is reading this item"}
        </p>
      )}
      {item.ai_status === "failed" && (
        <p role="alert" className="mb-4 text-destructive">The last analysis failed. {item.ai_error}</p>
      )}
      {summary ? (
        <>
          <p className="max-w-[46ch] text-xl leading-[1.4] font-medium text-pretty">{summary.short_summary}</p>
          <h3 className="mt-8 mb-2 font-semibold">Key takeaways</h3>
          <ul className="max-w-[68ch] list-[square] space-y-2 pl-5 leading-relaxed text-soft marker:text-muted-foreground">
            {summary.key_takeaways.map((point) => <li key={point} className="pl-1">{point}</li>)}
          </ul>
          <button type="button" aria-expanded={more} aria-controls="longer-summary" onClick={() => setMore(!more)} className="link mt-5">
            {more ? "Read less" : "Read more"}
          </button>
          <p id="longer-summary" hidden={!more} className="mt-3 max-w-[68ch] leading-relaxed text-soft">{summary.detailed_summary}</p>
          {summary.entities.length > 0 && (
            <>
              <h3 className="mt-8 mb-2 font-semibold">Mentioned</h3>
              <ul className="flex flex-wrap gap-x-5 gap-y-1 ">
                {summary.entities.map((e) => <li key={`${e.name}-${e.type}`}>{e.name} <span className="text-muted-foreground">{e.type}</span></li>)}
              </ul>
            </>
          )}
          <div className="mt-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm text-muted-foreground">
            <p>
              Written by {summary.model}, {formatDateTime(summary.generated_at)}. {summary.input_truncated && "Based on the first part of a long text. "}Check important claims against the original.
            </p>
            {!working && <Button size="sm" label="Analyse again" isDisabled={!ready} isLoading={analyse.isPending} onClick={() => analyse.mutate(item.id)} />}
          </div>
        </>
      ) : !working && (
        <>
          <p className="max-w-[60ch] text-soft">
            {!item.analysable ? "This source only provides a headline, which is too little to summarise reliably. Open the original to read it."
            : ready ? "This item has not been analysed yet." : ai?.message ?? "Checking the local model."}
          </p>
          {item.analysable && <div className="mt-4"><Button label="Analyse this item" isDisabled={!ready} isLoading={analyse.isPending} onClick={() => analyse.mutate(item.id)} /></div>}
        </>
      )}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="border-t py-3 first:border-t-0"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-0.5 break-words">{children}</dd></div>;
}

export function ItemView() {
  const { id } = useParams<{ id: string }>();
  const { data, error, refetch } = useItem(Number(id));
  const preview = useItemPreview(Number(id));
  const back = useAnimatedBack(Number(id), "/discover");
  const item = data ?? preview;
  useMarkRead(data);
  const { discussion_url: discussion, pdf_url: pdf } = (item?.extra ?? {}) as { discussion_url?: string; pdf_url?: string };

  if (!/^\d+$/.test(id)) return <EmptyState title="That item is not in your library">The address may be mistyped.</EmptyState>;
  if (error && !item) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!item) return <ListSkeleton rows={3} />;
  const facts = itemFacts(item);

  return (
    <article>
      <div className="mb-5 -ml-3"><Button variant="ghost" label="Back" icon={<Icon icon={ArrowLeftIcon} size="sm" />} onClick={back} /></div>
      <ItemMeta item={item} />
      <ItemTitle id={item.id}><h1 data-title={item.id} className="display mt-3 w-fit max-w-[32ch] text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.15] text-balance break-words">{item.title}</h1></ItemTitle>
      {item.author && <p className="mt-4 line-clamp-2 max-w-[80ch] text-sm text-muted-foreground">By {item.author}</p>}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="primary" label="Open original" href={safeHref(item.url)} target="_blank" rel="noopener noreferrer" />
        <SaveButton item={item} showLabel />
        {discussion && safeHref(discussion) && discussion !== item.url && (
          <Button label="Discussion" href={discussion} target="_blank" rel="noopener noreferrer" />
        )}
        {pdf && safeHref(pdf) && <Button label="PDF" href={pdf} target="_blank" rel="noopener noreferrer" />}
      </div>

      {/* The title is already known from the list, so only the text below it has to load. */}
      {!data ? <div className="mt-10">{error ? <ErrorState error={error} onRetry={() => refetch()} /> : <ListSkeleton rows={3} />}</div> : (
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
          <Analysis item={data} />
          <section className="rounded-xl bg-reading px-5 py-6 sm:px-8 sm:py-8">
            <h2 className="display mb-4 text-xl">{data.content_type === "paper" ? "Abstract" : data.content_type === "repository" ? "About" : "Content from the source"}</h2>
            {data.content ? <RichText>{data.content}</RichText> : <p className="text-sm text-muted-foreground">The source shared only the headline. Open the original to read the full text.</p>}
          </section>
        </div>
        <aside className="grid min-w-0 gap-8">
          <Section title="Your note"><NoteEditor item={data} /></Section>
          <Section title="Details">
            <Card padding={0}><dl className="px-4 py-1">
              <Fact label="Source">{data.source_name}</Fact>
              <Fact label="Type">{CONTENT_LABELS[data.content_type]}</Fact>
              <Fact label={data.content_type === "repository" ? "Created" : "Published"}>{formatDate(data.published_at)}</Fact>
              <Fact label="Collected">{formatDateTime(data.collected_at)}</Fact>
              {facts.length > 0 && <Fact label="At last collection">{facts.join(", ")}</Fact>}
              {data.topics.length > 0 && <Fact label="Topics"><span className="flex flex-wrap gap-x-4 gap-y-1"><TopicLinks topics={data.topics} /></span></Fact>}
              {data.keywords.length > 0 && (
                <Fact label="Keywords">
                  <span className="flex flex-wrap gap-x-3 gap-y-1">
                    {data.keywords.map((k) => <Link key={k} href={`/search?q=${encodeURIComponent(k)}`} className="link">{k}</Link>)}
                  </span>
                </Fact>
              )}
            </dl></Card>
          </Section>
          {data.related.length > 0 && (
            <Section title="Related items">
              <Card padding={0}><ul className="px-4 py-1">
                {data.related.map((r) => (
                  <li key={r.id} className="border-t py-3 first:border-t-0"><Link href={`/item/${r.id}`} className="mb-1 block leading-snug font-semibold break-words underline-offset-4 hover:underline">{r.title}</Link><ItemMeta item={r} /></li>
                ))}
              </ul></Card>
            </Section>
          )}
        </aside>
      </div>
      )}
    </article>
  );
}
