import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";

import { RichText } from "@/components/rich-text";
import { DiscoverView } from "@/components/views/discover";
import { ItemView } from "@/components/views/item";
import { starterQuestions } from "@/components/views/research";
import { SettingsView } from "@/components/views/settings";
import { SourcesView } from "@/components/views/sources";
import { TrendsView } from "@/components/views/trends";
import type { Dashboard } from "@/types/api";

import { item, mockApi, page, renderApp } from "./helpers";

beforeEach(() => localStorage.clear());

it("sorts Discover by relevance at first and remembers another choice", async () => {
  const calls = mockApi({ "GET /content": page([item({ ai_status: "completed", short_summary: "One line.", relevance_score: 91 })]) });
  const first = renderApp(<DiscoverView />, "/discover");
  expect(await screen.findByText("One line.")).toBeInTheDocument();
  expect(screen.getByText("AI summary")).toBeInTheDocument();
  expect(screen.getByText("91")).toBeInTheDocument();
  expect(calls.find((c) => c.path === "/content")!.query.get("sort")).toBe("relevance");
  await userEvent.click(screen.getByRole("combobox", { name: /sort/i }));
  await userEvent.click(await screen.findByRole("option", { name: /newest/i }));
  await waitFor(() => expect(calls.at(-1)!.query.get("sort")).toBe("newest"));
  first.unmount();
  calls.length = 0;
  renderApp(<DiscoverView />, "/discover");
  await waitFor(() => expect(calls.find((c) => c.path === "/content")?.query.get("sort")).toBe("newest"));
});

it("keeps the longer summary closed, and leaves out Related when nothing is close", async () => {
  const detail = {
    ...item({ read: true, ai_status: "completed" }), content: "Text.", ai_error: null, analysable: true, related: [],
    summary: { short_summary: "Short.", detailed_summary: "The longer paragraph.", key_takeaways: ["One"], entities: [], keywords: [], relevance_score: 80, model: "qwen3:4b", generated_at: "2026-12-21T10:00:00Z", input_truncated: false },
  };
  mockApi({ "GET /content/1": detail });
  renderApp(<ItemView />, "/item/1");
  const longer = await screen.findByText("The longer paragraph.");
  expect(longer).not.toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Read more" }));
  expect(longer).toBeVisible();
  expect(screen.queryByRole("heading", { name: /related/i })).not.toBeInTheDocument();
});

it("keeps headings, lists and code from an article, and never renders HTML", () => {
  const { container } = render(<RichText>{"## Setup\n\nRun `npm i` <b>now</b>.\n\n- one\n- two\n\n1. first\n\n```\nconst a = 1;\n```"}</RichText>);
  expect(screen.getByRole("heading", { name: "Setup" })).toBeInTheDocument();
  expect(container.querySelectorAll("ul li")).toHaveLength(2);
  expect(container.querySelectorAll("ol li")).toHaveLength(1);
  expect(container.querySelector("pre")).toHaveTextContent("const a = 1;");
  expect(container.querySelector("b")).toBeNull();
});

it("builds starter questions only from what was collected", () => {
  expect(starterQuestions(undefined)).toEqual([]);
  expect(starterQuestions({ trending: [], top: [] } as unknown as Dashboard)).toEqual([]);
  const questions = starterQuestions({ trending: [{ name: "Robotics", count: 3 }, { name: "Empty", count: 0 }], top: [item({ title: "Arms", content_type: "paper" })] } as unknown as Dashboard);
  expect(questions).toEqual(["What is new in Robotics this week?", "What does the paper “Arms” find?"]);
});

const day = { date: "2026-12-24", count: 3 };
const report = (reliable: boolean) => ({
  window: { days: 30, start: "2026-11-27", end: "2026-12-26", previous_start: "2026-10-28", oldest_collected_at: "2026-12-24T10:00:00Z", comparison_reliable: reliable, note: null },
  total: 9, previous_total: 5, topics: [{ slug: "ai", name: "AI", count: 9, previous: 0 }], timeline: { dates: [day.date], series: [] },
  keywords: [], sources: [], published: [day], published_previous: [day], collected: [day],
});

it("compares periods in Trends only when the earlier one was collected in full", async () => {
  mockApi({ "GET /trends": report(false) });
  const young = renderApp(<TrendsView />, "/trends");
  expect(await screen.findByText(/9 items published/)).toBeInTheDocument();
  expect(screen.queryByText(/was 0|days before|Period before/)).not.toBeInTheDocument();
  young.unmount();
  mockApi({ "GET /trends": report(true) });
  renderApp(<TrendsView />, "/trends");
  expect(await screen.findByText(/in the 30 days before/)).toBeInTheDocument();
});

it("collects one source from its menu", async () => {
  const source = { id: 3, name: "Example Blog", type: "rss", url: "https://example.com/feed.xml", config: {}, enabled: true, interval_minutes: 120, last_success_at: null, last_error: null, item_count: 4, active_job: null };
  const calls = mockApi({ "GET /sources": [source], "GET /collection/jobs": page([]), "POST /sources/3/collect": {} });
  renderApp(<SourcesView />, "/sources");
  await userEvent.click(await screen.findByRole("button", { name: "More options for Example Blog" }));
  await userEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Collect now" }));
  await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/sources/3/collect")).toBe(true));
});

it("puts interests first in Settings and keeps technical options closed", async () => {
  mockApi({ "GET /settings": { ai_enabled: true, ai_model: "qwen3:4b", ai_fallback_model: "qwen3:1.7b", ai_auto_analyse: true, ai_batch_size: 5, ai_batch_interval_minutes: 10, interests: "robots", collection_enabled: true, default_interval_minutes: 120 } });
  renderApp(<SettingsView />, "/settings");
  expect(await screen.findByRole("textbox", { name: "Your interests" })).toHaveValue("robots");
  expect(screen.getAllByRole("heading", { level: 2 })[0]).toHaveTextContent("Your interests");
  expect(screen.getByLabelText("Fallback model")).not.toBeVisible();
  await userEvent.click(screen.getByText("Advanced"));
  await waitFor(() => expect(screen.getByLabelText("Fallback model")).toBeVisible());
});
