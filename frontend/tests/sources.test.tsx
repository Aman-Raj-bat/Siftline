import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";

import { SourceDialog } from "@/components/source-dialog";
import { SourcesView } from "@/components/views/sources";

import { mockApi, page, renderApp } from "./helpers";

const source = {
  id: 3, name: "Example Blog", type: "rss", url: "https://example.com/feed.xml", config: { limit: 50 }, enabled: true, interval_minutes: 120,
  last_success_at: null, last_error: "The feed took too long to answer.", item_count: 4, active_job: null,
};

it("shows the last error and can turn a source off", async () => {
  const calls = mockApi({ "GET /sources": [source], "GET /collection/jobs": page([]), "PATCH /sources/3": { ...source, enabled: false } });
  renderApp(<SourcesView />, "/sources");
  expect(await screen.findByText("The feed took too long to answer.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("switch", { name: "Disable Example Blog" }));
  await waitFor(() => expect(calls).toContainEqual(expect.objectContaining({ method: "PATCH", path: "/sources/3", body: { enabled: false } })));
});

it("shows why a feed was refused and keeps the form open", async () => {
  mockApi({ "POST /sources/check-feed": () => Response.json({ error: { code: "blocked_url", message: "That address is on a private network." } }, { status: 422 }) });
  renderApp(<SourceDialog defaultInterval={120} onClose={() => {}} />);
  await userEvent.type(await screen.findByLabelText(/^Feed address/), "http://192.168.0.1/feed");
  await userEvent.click(screen.getByRole("button", { name: "Test" }));
  expect(await screen.findByText("That address is on a private network.")).toBeInTheDocument();
});

it("fills in a tested feed's name without replacing one the user typed", async () => {
  mockApi({ "POST /sources/check-feed": (_: URL, init?: RequestInit) => ({ url: JSON.parse(String(init!.body)).url, title: String(init!.body).includes("two") ? "Feed two" : "Feed one", entries: 2 }) });
  renderApp(<SourceDialog defaultInterval={120} onClose={() => {}} />);
  const url = await screen.findByLabelText(/^Feed address/);
  const name = screen.getByLabelText(/^Name/);
  const test = async (address: string) => {
    await userEvent.clear(url);
    await userEvent.type(url, address);
    await userEvent.click(screen.getByRole("button", { name: "Test" }));
    await screen.findByText(/2 entries|2 items/);
  };
  await test("https://a.com/one");
  expect(name).toHaveValue("Feed one");
  await test("https://a.com/two");
  expect(name).toHaveValue("Feed two");
  await userEvent.clear(name);
  await userEvent.type(name, "Mine");
  await test("https://a.com/one");
  expect(name).toHaveValue("Mine");
});
