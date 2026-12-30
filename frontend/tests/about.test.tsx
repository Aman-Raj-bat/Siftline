import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AboutView } from "@/components/views/about";
import { OverviewView } from "@/components/views/overview";
import { item, mockApi, renderApp } from "@/tests/helpers";

const dashboard = (overrides = {}) => ({
  "GET /dashboard": {
    stats: { total_items: 30, new_items: 30, analysed_items: 12 }, top: [item({ relevance_score: 91, short_summary: "A summary." })], latest: [],
    trending: [], pipeline: [], kinds: [{ kind: "article", collected: 20, read: 10, top: 1 }, { kind: "paper", collected: 10, read: 2, top: 0 }],
    ...overrides,
  },
});
const EMPTY = { stats: { total_items: 0, new_items: 0, analysed_items: 0 }, top: [], kinds: [] };

beforeEach(() => localStorage.clear());

describe("What is Siftline", () => {
  it("explains the app with this library's own numbers", async () => {
    mockApi(dashboard());
    renderApp(<AboutView />, "/about");
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: "30 items collected: 18 not read by the AI, 11 read, further from your interests, 1 closest to your interests" })).toBeInTheDocument();
    expect(screen.getByText("12 items read so far")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "A small language model" })).toHaveAttribute("href", "/item/1");
  });

  it("shows no numbers or example when nothing has been collected", async () => {
    const calls = mockApi(dashboard(EMPTY));
    renderApp(<AboutView />, "/about");
    await vi.waitFor(() => expect(calls.some((c) => c.path === "/dashboard")).toBe(true));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(/read so far/)).toBeNull();
    expect(screen.queryByText("A result from your library")).toBeNull();
  });

  it("opens an answer", async () => {
    mockApi(dashboard());
    renderApp(<AboutView />, "/about");
    const question = screen.getByRole("button", { name: "What does it cost?" });
    expect(question).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(question);
    expect(question).toHaveAttribute("aria-expanded", "true");
  });
});

describe("Introduction on Overview", () => {
  it("links to the explanation and stays closed once closed", async () => {
    mockApi(dashboard());
    const first = renderApp(<OverviewView />, "/");
    const link = await screen.findByRole("link", { name: "See how it works" });
    expect(link).toHaveAttribute("href", "/about");
    await userEvent.click(screen.getByRole("button", { name: "Close this introduction" }));
    expect(screen.queryByText("New here?")).toBeNull();
    first.unmount();
    renderApp(<OverviewView />, "/");
    const main = within(document.body);
    expect(await main.findByRole("heading", { name: /Worth reading/ })).toBeInTheDocument();
    expect(main.queryByText("New here?")).toBeNull();
  });
});
