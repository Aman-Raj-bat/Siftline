import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";

import { AnswerBody, ResearchView } from "@/components/views/research";
import type { Citation } from "@/types/api";

import { aiStatus, mockApi, renderApp } from "./helpers";

const citation = {
  marker: 1, content_id: 7, title: "Agents in production", url: "https://example.com/agents", source_name: "Example Blog", published_at: "2026-12-20T10:00:00Z",
} as Citation;
const sections = { facts: [{ text: "Agents were tested on 70 websites.", sources: [1], unverified_numbers: [] as string[] }], interpretation: "Interest is broad.", gaps: "" };

it("links each citation to the original source", async () => {
  mockApi({});
  renderApp(<AnswerBody sections={sections} citations={[citation]} />);
  expect(screen.getByRole("link", { name: "Source 1: Agents in production" })).toHaveAttribute("href", "https://example.com/agents");
  expect(screen.getByText(/not a sourced fact/)).toBeInTheDocument();
});

it("flags a figure that is missing from the cited text", () => {
  mockApi({});
  renderApp(<AnswerBody sections={{ ...sections, facts: [{ ...sections.facts[0], unverified_numbers: ["70"] }] }} citations={[citation]} />);
  expect(screen.getByText(/Check the figure 70/)).toBeInTheDocument();
});

it("asks a question and shows the streamed answer with its sources", async () => {
  const base = { id: 1, kind: "answer", sections: null, citations: [], evidence_count: 0, model: null, duration_ms: 0, created_at: "2026-12-24T10:00:00Z" };
  const question = { ...base, role: "user", content: "What is new in agents?" };
  const answer = { ...base, id: 2, role: "assistant", content: "x", sections, citations: [citation], evidence_count: 3, model: "qwen3:4b", duration_ms: 9000 };
  const session = { id: 5, title: "What is new in agents?", created_at: base.created_at, updated_at: base.created_at };
  let finished = false;
  const calls = mockApi({
    "POST /research/sessions": { ...session, messages: [] },
    "GET /research/sessions/5": () => ({ ...session, messages: finished ? [question, answer] : [] }),
    "POST /research/sessions/5/messages": () => {
      finished = true;
      return new Response([{ type: "question", message: question }, { type: "answer", message: answer }].map((e) => JSON.stringify(e) + "\n").join(""));
    },
  });
  renderApp(<ResearchView />, "/research");
  await userEvent.type(screen.getByRole("textbox", { name: "Your question" }), "What is new in agents?{Enter}");
  expect(await screen.findByText("Agents were tested on 70 websites.")).toBeInTheDocument();
  expect(screen.getByText(/Written by qwen3:4b in 9 s from 3 matching items/)).toBeInTheDocument();
  expect(calls.find((c) => c.path.endsWith("/messages"))!.body).toMatchObject({ question: "What is new in agents?" });
});

it("explains what still works when the model is offline", async () => {
  mockApi({ "GET /ai/status": aiStatus({ state: "offline", message: "Ollama is not running.", active_model: null }) });
  renderApp(<ResearchView />, "/research");
  expect(await screen.findByText(/matching sources are shown without a written answer/)).toBeInTheDocument();
});
