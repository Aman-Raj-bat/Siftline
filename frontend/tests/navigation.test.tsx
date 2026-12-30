import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";

import { AppShell } from "@/components/shell/app-shell";
import { CommandMenu } from "@/components/shell/command-menu";
import { Sidebar } from "@/components/shell/sidebar";

import { aiStatus, mockApi, navigation, renderApp } from "./helpers";

it("links to every section and marks the current one", async () => {
  mockApi({});
  renderApp(<Sidebar />, "/trends?days=7");
  const links = ["Overview", "Discover", "Research Assistant", "Trends", "Saved Items", "Sources", "Settings"];
  const hrefs = links.map((name) => screen.getByRole("link", { name }).getAttribute("href"));
  expect(hrefs).toEqual(["/", "/discover", "/research", "/trends", "/saved", "/sources", "/settings"]);
  expect(screen.getByRole("link", { name: "Trends" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
  expect(screen.queryByRole("link", { name: "Search" })).not.toBeInTheDocument();
  // The badge counts unread items, and a model that is simply ready is not reported.
  expect(await screen.findByText("3")).toHaveTextContent("3 unread");
  expect(screen.queryByText(/AI|qwen/)).not.toBeInTheDocument();
});

it("says when the local model is working", async () => {
  mockApi({ "GET /ai/status": aiStatus({ queue: { pending: 0, queued: 2, processing: 1, completed: 0, failed: 0, skipped: 0 } }) });
  renderApp(<Sidebar />);
  expect(await screen.findByText("Analysing 3 items")).toBeInTheDocument();
});

it("shows when Ollama is offline", async () => {
  mockApi({ "GET /ai/status": aiStatus({ state: "offline", active_model: null }) });
  renderApp(<Sidebar />);
  expect(await screen.findByText("AI offline")).toBeInTheDocument();
  expect(screen.getByText("Start Ollama to enable")).toBeInTheDocument();
});

it("shows when the backend is offline", async () => {
  mockApi({ "GET /system/status": () => { throw new TypeError("Failed to fetch"); } });
  renderApp(<Sidebar />);
  expect(await screen.findByText("Backend offline")).toBeInTheDocument();
});

it("opens the command menu from the keyboard and searches from it", async () => {
  mockApi({ "GET /system/notifications": [] });
  const user = userEvent.setup();
  renderApp(<AppShell><p>Page</p></AppShell>);
  await user.keyboard("{Control>}k{/Control}");
  await user.type(await screen.findByRole("combobox"), "agents");
  await user.click(await screen.findByRole("option", { name: /search.*agents/i }));
  expect(navigation.url).toBe("/search?q=agents");
});

it("searches for what was typed when Enter is pressed", async () => {
  mockApi({ "GET /search": { items: [], total: 0, page: 1, page_size: 6 } });
  renderApp(<CommandMenu open onOpenChange={() => {}} />);
  await userEvent.type(await screen.findByRole("combobox"), "agents{Enter}");
  expect(navigation.url).toBe("/search?q=agents");
});
