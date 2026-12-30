import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { DiscoverView } from "@/components/views/discover";
import { SearchView } from "@/components/views/search";

import { item, mockApi, navigation, page, renderApp } from "./helpers";

const searchPage = (items: ReturnType<typeof item>[]) => page(items, { query: "language", took_ms: 4, engine: "fts5" });

describe("Discover", () => {
  it("shows placeholders while loading, then the items", async () => {
    let release = (value: unknown) => value;
    mockApi({ "GET /content": () => new Promise((resolve) => { release = resolve as never; }) });
    renderApp(<DiscoverView />, "/discover");
    expect(screen.getByLabelText(/loading/i)).toBeInTheDocument();
    await waitFor(() => release(page([item()])));
    expect(await screen.findByRole("link", { name: "A small language model" })).toHaveAttribute("href", "/item/1");
  });

  it("offers a retry when loading fails", async () => {
    let attempts = 0;
    mockApi({ "GET /content": () => (attempts++ ? page([item()]) : Response.json({ error: { code: "internal", message: "The database is busy." } }, { status: 500 })) });
    renderApp(<DiscoverView />, "/discover");
    expect(await screen.findByText("The database is busy.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("link", { name: "A small language model" })).toBeInTheDocument();
  });

  it("sends the filters from the address bar to the API", async () => {
    const calls = mockApi({ "GET /content": page([]) });
    renderApp(<DiscoverView />, "/discover?type=paper&topic=ai-agents");
    expect(await screen.findByText("No items match these filters")).toBeInTheDocument();
    const { query } = calls.find((c) => c.path === "/content")!;
    expect([...query.values()]).toEqual(expect.arrayContaining(["paper", "ai-agents"]));
  });

  it("saves an item", async () => {
    const calls = mockApi({ "GET /content": page([item()]), "PUT /saved/1": item({ saved: true }) });
    renderApp(<DiscoverView />, "/discover");
    await userEvent.click(await screen.findByRole("button", { name: "Save: A small language model" }));
    await waitFor(() => expect(calls).toContainEqual(expect.objectContaining({ method: "PUT", path: "/saved/1" })));
  });
});

describe("Search", () => {
  it("searches as you type and highlights matches", async () => {
    const calls = mockApi({ "GET /search": searchPage([item()]) });
    renderApp(<SearchView />, "/search");
    await userEvent.type(screen.getByRole("textbox", { name: "Search your library" }), "language");
    const heading = await screen.findByRole("link", { name: "A small language model" });
    expect(within(heading).getByText("language").tagName).toBe("MARK");
    expect(navigation.url).toBe("/search?q=language");
    expect(screen.getByText(/^1 result for “language”/)).toBeInTheDocument();
    // One request after typing stops, not one per letter.
    expect(calls.filter((c) => c.path === "/search")).toHaveLength(1);
  });

  it("says when nothing matches", async () => {
    mockApi({ "GET /search": searchPage([]) });
    renderApp(<SearchView />, "/search?q=zebra");
    expect(await screen.findByText("No results")).toBeInTheDocument();
  });

  it("follows a search opened from elsewhere", async () => {
    mockApi({ "GET /search": searchPage([item()]) });
    renderApp(<SearchView />, "/search?q=first");
    navigation.go("/search?q=second");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Search your library" })).toHaveValue("second"));
  });
});
