"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { WorkingSquares } from "@/components/squares";
import { ErrorState, PanelSkeleton } from "@/components/states";
import { toast } from "@/components/toast";
import { showError, useAiStatus, useDashboard, useSession, useSessions } from "@/hooks/use-siftline";
import { useUrlState } from "@/hooks/use-url-state";
import { api, streamQuestion } from "@/lib/api";
import { formatDate, plural, relativeTime, safeHref } from "@/lib/format";
import type { Citation, Dashboard, ResearchMessage, ResearchSessionDetail, Sections } from "@/types/api";

/** Starter questions about what was really collected this week: its busiest topics and most relevant items. */
export function starterQuestions(week: Dashboard | undefined): string[] {
  if (!week) return [];
  const [first, second, third] = week.trending.filter((topic) => topic.count > 0).map((topic) => topic.name);
  const [top, next] = week.top.filter((item) => item.title.length <= 120);
  return [
    first && `What is new in ${first} this week?`,
    top && (top.content_type === "paper" ? `What does the paper “${top.title}” find?` : `What is “${top.title}” about?`),
    second && third && `How do this week’s items on ${second} and ${third} compare?`,
    next && `Why does “${next.title}” matter?`,
  ].filter((question) => typeof question === "string");
}

function CitationChip({ citation, marker }: { citation?: Citation; marker: number }) {
  const chip = "figures mx-0.5 inline-grid h-5 min-w-5 place-items-center rounded-sm bg-soft px-1 align-[1px] text-xs text-primary-foreground";
  if (!citation) return <span className={chip}>{marker}</span>;
  return (
    <Tooltip content={<><span className="block font-semibold">{citation.title}</span><span>{citation.source_name}, {formatDate(citation.published_at)}</span></>}>
      <a href={safeHref(citation.url)} target="_blank" rel="noopener noreferrer" className={cn(chip, "hover:bg-white hover:text-black")} aria-label={`Source ${marker}: ${citation.title}`}>{marker}</a>
    </Tooltip>
  );
}

export function AnswerBody({ sections, citations }: { sections: Sections; citations: Citation[] }) {
  const byMarker = new Map(citations.map((c) => [c.marker, c]));
  return (
    <div className="space-y-7">
      {sections.facts.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-muted-foreground">From your sources</h3>
          <ul className="space-y-4 text-lg leading-[1.6]">
            {sections.facts.map((fact, i) => (
              <li key={i} className="rise">
                {fact.text}{" "}
                {fact.sources.map((n) => <CitationChip key={n} marker={n} citation={byMarker.get(n)} />)}
                {fact.unverified_numbers.length > 0 && (
                  <span className="mt-1 block text-sm text-warning">Check the figure {fact.unverified_numbers.join(", ")}: it is not in the cited text</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {sections.interpretation && (
        <section className="rounded-xl bg-card px-5 py-4">
          <h3 className="mb-1.5 text-sm font-semibold text-ai">Interpretation by the AI, not a sourced fact</h3>
          <p className="leading-relaxed text-soft">{sections.interpretation}</p>
        </section>
      )}
      {sections.gaps && (
        <p className="leading-relaxed text-muted-foreground"><span className="font-semibold text-foreground">Not covered: </span>{sections.gaps}</p>
      )}
    </div>
  );
}

/** The evidence stands beside the answer, numbered the same way as the marks in the text. */
function Sources({ citations }: { citations: Citation[] }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Sources</h3>
      <ol>
        {citations.map((c) => (
          <li key={c.marker} className="flex gap-3 border-t py-3 text-base">
            <span className="figures grid size-5 shrink-0 place-items-center rounded-sm bg-soft text-xs text-primary-foreground">{c.marker}</span>
            <span className="min-w-0">
              <a href={safeHref(c.url)} target="_blank" rel="noopener noreferrer" className="line-clamp-3 leading-snug font-semibold break-words underline-offset-4 hover:underline">{c.title}</a>
              <span className="mt-1 block text-sm text-muted-foreground">{c.source_name}, {formatDate(c.published_at)}</span>
              {c.content_id && <Link href={`/item/${c.content_id}`} className="link text-sm text-muted-foreground">View in library</Link>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const Question = ({ children }: { children: string }) => (
  <h2 className="display max-w-[28ch] pt-4 text-2xl leading-tight text-pretty break-words">{children}</h2>
);

function Message({ message }: { message: ResearchMessage }) {
  if (message.role === "user") return <Question>{message.content}</Question>;
  return (
    <div className={cn("grid items-start gap-x-12 gap-y-8", message.citations.length > 0 && "xl:grid-cols-[minmax(0,1fr)_17rem]")}>
      <div className="max-w-[44rem] min-w-0">
        {message.kind === "insufficient" && <p className="mb-3 font-semibold text-warning">Not enough evidence in your library</p>}
        {message.sections && message.kind !== "evidence"
          ? <AnswerBody sections={message.sections} citations={message.citations} />
          : <p className="leading-relaxed">{message.content}</p>}
        <p className="mt-6 text-sm text-muted-foreground">
          {message.model ? `Written by ${message.model} in ${Math.max(1, Math.round(message.duration_ms / 1000))} s from ` : "Searched your library and found "}
          {plural(message.evidence_count, "matching item")}. Limited to what Siftline has collected.
        </p>
      </div>
      {message.citations.length > 0 && <Sources citations={message.citations} />}
    </div>
  );
}

/** Says what is happening and for how long, because a small local model can take a while. */
function Working({ status }: { status: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-2 font-semibold">
      <WorkingSquares />
      {status}<span aria-hidden className="figures font-normal text-muted-foreground">{seconds} s</span>
    </p>
  );
}

interface Live {
  question: string;
  status: string;
  sections: Sections | null;
}

export function ResearchView() {
  const url = useUrlState();
  const client = useQueryClient();
  const sessionId = Number(url.get("session")) || null;
  const sessions = useSessions();
  const session = useSession(sessionId);
  const ai = useAiStatus().data;
  const starters = starterQuestions(useDashboard(7).data);
  const [text, setText] = useState("");
  const [live, setLive] = useState<Live | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const messages = sessionId ? (session.data?.messages ?? []) : [];
  const unanswered = !live && messages.at(-1)?.role === "user" ? messages.at(-1)!.content : null;

  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would treat as a cleanup function.
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length, live?.question, live?.sections?.facts.length]);
  useEffect(() => () => abort.current?.abort(), []);

  const ask = async (question: string) => {
    if (live || question.trim().length < 3) return;
    setText("");
    setLive({ question, status: "Searching your library", sections: null });
    const controller = new AbortController();
    abort.current = controller;
    let id = sessionId;
    try {
      if (!id) {
        const created = await api.post<ResearchSessionDetail>("/research/sessions");
        id = created.id;
        client.setQueryData(["session", id], created);
        url.set({ session: id });
      }
      const key = ["session", id];
      const append = (message: ResearchMessage) =>
        client.setQueryData<ResearchSessionDetail>(key, (old) => old && { ...old, messages: [...old.messages, message] });
      await streamQuestion(id, question, (event) => {
        if (event.type === "status") setLive((l) => l && { ...l, status: event.text });
        else if (event.type === "sources") setLive((l) => l && { ...l, status: `Found ${plural(event.count, "relevant item")}` });
        else if (event.type === "partial") setLive((l) => l && { ...l, sections: event.sections });
        else if (event.type === "question") append(event.message);
        else if (event.type === "answer") {
          append(event.message);
          setLive(null);
        } else toast.error(event.message);
      }, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        showError(error);
        setText(question);
      }
    } finally {
      setLive(null);
      abort.current = null;
      void client.invalidateQueries({ queryKey: ["sessions"] });
      if (id) void client.invalidateQueries({ queryKey: ["session", id] });
    }
  };

  const open = (id: number | null) => {
    abort.current?.abort();
    url.set({ session: id });
  };

  const remove = async (id: number) => {
    try {
      await api.delete(`/research/sessions/${id}`);
      client.removeQueries({ queryKey: ["session", id] });
      if (id === sessionId) open(null);
      await client.invalidateQueries({ queryKey: ["sessions"] });
      toast.success("Conversation deleted");
    } catch (error) {
      showError(error);
    }
  };

  const fresh = !sessionId && !live;
  const composer = (
    <>
      {ai && ai.state !== "ready" && (
        <p className="mb-2 text-sm text-warning">{ai.message} You can still ask: matching sources are shown without a written answer.</p>
      )}
      <form
        onSubmit={(event) => { event.preventDefault(); void ask(text.trim()); }}
        className="flex items-end gap-3 rounded-xl border border-input bg-card p-3 outline-white focus-within:outline-2"
      >
        <textarea
          value={text} rows={1} maxLength={1000} aria-label="Your question"
          placeholder={fresh ? "Type a question about your library" : "Ask a follow-up"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void ask(text.trim());
            }
          }}
          className={cn("field-sizing-content max-h-48 flex-1 resize-none bg-transparent px-2 py-1.5 text-lg leading-normal outline-none placeholder:text-muted-foreground", fresh ? "min-h-24" : "min-h-9")}
        />
        {live
          ? <Button label="Stop" onClick={() => abort.current?.abort()} />
          : <Button type="submit" variant="primary" label="Ask" isDisabled={text.trim().length < 3} />}
      </form>
    </>
  );

  return (
    <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex min-h-[calc(100dvh-10rem)] min-w-0 flex-col">
        {fresh ? (
          <div className="max-w-[52rem]">
            <h1 className="display text-3xl leading-tight">Ask your library</h1>
            <p className="mt-2 mb-6 max-w-[62ch] text-base text-muted-foreground">
              Answers are written on this computer from items Siftline has already collected, and every fact links to its source. It does not search the live internet.
            </p>
            {composer}
            {starters.length > 0 && (
              <>
                <h2 className="display mt-10 mb-4 text-xl">Questions about this week’s items</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {starters.map((question) => (
                    <ClickableCard key={question} label={question} padding={4} onClick={() => void ask(question)}><p className="leading-snug text-pretty">{question}</p></ClickableCard>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : <h1 className="sr-only">{session.data?.title ?? "Research Assistant"}</h1>}
        {session.error && sessionId ? <ErrorState error={session.error} onRetry={() => session.refetch()} />
        : sessionId && !session.data ? <PanelSkeleton height={192} />
        : !fresh && (
          <div className="flex-1 space-y-7 pb-10" aria-live="polite">
            {messages.map((message) => <Message key={message.id} message={message} />)}
            {live && !messages.some((m) => m.role === "user" && m.content === live.question && m === messages.at(-1)) && <Question>{live.question}</Question>}
            {live && (
              <div className="max-w-[44rem] min-w-0 space-y-6">
                {live.sections && <AnswerBody sections={live.sections} citations={[]} />}
                <Working status={live.status} />
              </div>
            )}
            {unanswered && (
              <p className="flex flex-wrap items-center gap-3 text-muted-foreground">
                This question was stopped before it was answered.
                <Button size="sm" label="Ask again" onClick={() => void ask(unanswered)} />
              </p>
            )}
            <div ref={end} />
          </div>
        )}
        {!fresh && <div className="sticky bottom-0 mt-auto bg-background pt-3 pb-4">{composer}</div>}
      </div>

      <aside className="order-first min-w-0 lg:sticky lg:top-24 lg:order-none">
        <div className="flex gap-2">
          <Button label="New conversation" className="lg:w-full" onClick={() => open(null)} />
          <Button variant="ghost" label="Past conversations" className="lg:hidden" aria-expanded={showPast} onClick={() => setShowPast(!showPast)} />
        </div>
        <div className={cn("mt-6", !showPast && "max-lg:hidden")}>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground max-lg:hidden">Past conversations</h2>
          {sessions.data?.length === 0 && <p className="text-muted-foreground">None yet</p>}
          {!!sessions.data?.length && <Card padding={0}><ul className="scroll-slim max-h-64 overflow-y-auto lg:max-h-[calc(100dvh-16rem)]">
            {sessions.data?.map((s) => (
              <li key={s.id} className="group border-t px-4 py-3 first:border-t-0">
                <button type="button" onClick={() => { setShowPast(false); open(s.id); }} aria-current={s.id === sessionId ? "true" : undefined} className="block w-full text-left">
                  <span className={cn("line-clamp-2 leading-snug underline-offset-4 hover:underline", s.id === sessionId && "font-semibold")}>{s.title}</span>
                </button>
                <span className="mt-0.5 flex justify-between text-sm text-muted-foreground">
                  {relativeTime(s.updated_at)}
                  <button type="button" aria-label={`Delete conversation: ${s.title}`} onClick={() => setDeleting(s.id)} className="link hover:text-destructive">Delete</button>
                </span>
              </li>
            ))}
          </ul></Card>}
        </div>
      </aside>
      <ConfirmDialog
        open={deleting !== null} onOpenChange={(next) => !next && setDeleting(null)}
        title="Delete this conversation?" description="The questions, answers and citations are removed. Your collected items are not affected."
        action="Delete conversation" onConfirm={() => deleting !== null && remove(deleting)}
      />
    </div>
  );
}
