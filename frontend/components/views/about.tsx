"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { cn } from "cn";
import Link from "next/link";

import { Grain, ItemCard } from "@/components/item-card";
import { Sieve } from "@/components/sieve";
import { useDashboard, useSettings, useSources } from "@/hooks/use-siftline";
import { CONTENT_LABELS, formatNumber } from "@/lib/format";
import type { ContentType } from "@/types/api";

const KINDS: { kind: ContentType; from: string }[] = [
  { kind: "article", from: "Posts and news from blogs and sites that offer a feed" },
  { kind: "paper", from: "New research on arXiv, in the fields you pick" },
  { kind: "repository", from: "Software projects gaining stars on GitHub" },
  { kind: "story", from: "Links people are talking about on Hacker News" },
];

const QUESTIONS: { question: string; answer: React.ReactNode }[] = [
  {
    question: "Does anything leave my computer?",
    answer: "Siftline goes online to fetch from your sources, and once to download the AI model. Your interests, questions, notes and saved items stay in a file on this computer. There is no account.",
  },
  { question: "What does it cost?", answer: "Nothing. The sources are public, the AI model is free to use, and there is no subscription behind any feature." },
  {
    question: "Can the AI be wrong?",
    answer: "Yes. It is a small model, so it can misread an article or score it oddly. Everything it writes is labelled in yellow, and every item links to the original so you can check.",
  },
  {
    question: "Does it work without the AI?",
    answer: "Collecting, searching, saving and trends all work. You go without summaries, scores and written answers. The Research Assistant shows matching items instead.",
  },
  { question: "Does it search the whole internet?", answer: <>No. It only knows what your sources have published since you started collecting. You can <Link href="/sources" className="link">add or remove sources</Link> at any time.</> },
];

function Step({ title, children, fact, href, action }: { title: string; children: string; fact?: string; href: string; action: string }) {
  return (
    <li className="grid gap-x-10 gap-y-2 border-t px-5 py-5 first:border-t-0 md:grid-cols-[11rem_minmax(0,1fr)_auto] md:items-baseline">
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="max-w-[62ch]">
        <p className="text-soft">{children}</p>
        {fact && <p className="mt-1 text-sm text-muted-foreground">{fact}</p>}
      </div>
      <Link href={href} className="link w-fit text-sm">{action}</Link>
    </li>
  );
}

/** Explains Siftline to someone who has never seen it, using what is really in this library. */
export function AboutView() {
  const month = useDashboard(30).data;
  const sources = useSources().data;
  const interests = useSettings().data?.interests.trim();
  const on = sources?.filter((source) => source.enabled).length;
  const example = month?.top[0];
  const full = (month?.stats.new_items ?? 0) > 0;

  return (
    <div className="space-y-16">
      <section className={cn("grid items-center gap-x-12 gap-y-10", full && "lg:grid-cols-2")}>
        <div>
          <h1 className="display max-w-[14ch] text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.05]">A reading list that sorts itself</h1>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-soft">
            Siftline collects new articles, research papers, code projects and discussions from places you choose. An AI model on your own computer reads them, sums each one up, and puts the few closest to your interests first.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button variant="primary" size="lg" href="/" label="See what it found" />
            <Button size="lg" href="/settings#your-interests" label="Set your interests" />
          </div>
        </div>
        {full && (
          <div>
            <Sieve kinds={month!.kinds} />
            <p className="mt-3 text-sm text-muted-foreground">Your library over the last 30 days. Each square is something Siftline collected for you</p>
          </div>
        )}
      </section>

      <section>
        <h2 className="display mb-4 text-2xl">How it works</h2>
        <Card padding={0}>
          <ol>
            <Step title="It collects" href="/sources" action="Sources" fact={on ? `${formatNumber(on)} of your sources are on` : undefined}>
              Siftline checks your sources on a schedule and keeps what is new. The same thing is never stored twice.
            </Step>
            <Step title="It reads" href="/discover" action="Discover" fact={month && full ? `${formatNumber(month.stats.analysed_items)} items read so far` : undefined}>
              The AI goes through new items one by one, writes a short summary, and scores each from 0 to 100 against your interests.
            </Step>
            <Step title="You choose" href="/" action="Overview" fact={interests ? `Your interests: ${interests}` : undefined}>
              The best matches come first. Save what you want to keep, add a note, or open the original.
            </Step>
            <Step title="You ask" href="/research" action="Research Assistant">
              Put a question to everything you have collected. The answer links each fact to the item it came from.
            </Step>
          </ol>
        </Card>
      </section>

      <section className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <h2 className="display text-2xl">What the colours mean</h2>
          <ul className="mt-4 space-y-4">
            {KINDS.map(({ kind, from }) => (
              <li key={kind} className="flex gap-3">
                <span className="flex h-6 items-center"><Grain kind={kind} className="size-3.5" /></span>
                <span><span className="block font-semibold">{CONTENT_LABELS[kind]}</span><span className="text-muted-foreground">{from}</span></span>
              </li>
            ))}
            <li className="flex gap-3">
              <span className="flex h-6 items-center"><span aria-hidden className="h-1 w-3.5 bg-ai" /></span>
              <span><span className="block font-semibold">Written or scored by the AI</span><span className="text-muted-foreground">Yellow is used for nothing else, so you always know who is talking</span></span>
            </li>
          </ul>
        </div>
        {example && (
          <div>
            <h2 className="display mb-4 text-2xl">A result from your library</h2>
            <Card padding={0}><ItemCard item={example} /></Card>
            <p className="mt-3 max-w-[62ch] text-sm text-muted-foreground">
              From the top: what kind of thing it is and where it was published, how well it matches your interests, its title, and the summary. Topics are links to similar items.
            </p>
          </div>
        )}
      </section>

      <section>
        <h2 className="display mb-4 text-2xl">Questions and answers</h2>
        <Card padding={0}>
          {QUESTIONS.map(({ question, answer }) => (
            <div key={question} className="border-t px-5 py-4 first:border-t-0">
              <Collapsible defaultIsOpen={false} trigger={<span className="font-semibold">{question}</span>}>
                <p className="max-w-[68ch] pt-2 text-soft">{answer}</p>
              </Collapsible>
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}
