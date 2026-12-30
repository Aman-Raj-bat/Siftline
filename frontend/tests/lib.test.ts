import { describe, expect, it } from "vitest";

import { api, ApiError, streamQuestion } from "@/lib/api";
import { plural, safeHref } from "@/lib/format";

import { mockApi } from "./helpers";

describe("safeHref", () => {
  it("only allows web links from collected content", () => {
    expect(safeHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("data:text/html,hi")).toBeUndefined();
    expect(safeHref("not a url")).toBeUndefined();
  });
});

it("writes singular and plural counts", () => {
  expect(plural(1, "item")).toBe("1 item");
  expect(plural(1200, "item")).toBe("1,200 items");
});

describe("api", () => {
  it("turns an error response into an ApiError with the server's message", async () => {
    mockApi({ "GET /content/9": () => Response.json({ error: { code: "not_found", message: "That item no longer exists." } }, { status: 404 }) });
    await expect(api.get("/content/9")).rejects.toMatchObject({ message: "That item no longer exists.", status: 404 });
  });

  it("explains when the backend cannot be reached", async () => {
    mockApi({ "GET /content": () => { throw new TypeError("Failed to fetch"); } });
    await expect(api.get("/content")).rejects.toBeInstanceOf(ApiError);
  });

  it("reads streamed events even when a line is split between chunks", async () => {
    const parts = ['{"type":"status","te', 'xt":"Reading"}\n{"type":"sources",', '"count":3}\n'];
    mockApi({
      "POST /research/sessions/1/messages": () => new Response(new ReadableStream({
        start(controller) {
          parts.forEach((p) => controller.enqueue(new TextEncoder().encode(p)));
          controller.close();
        },
      })),
    });
    const seen: string[] = [];
    await streamQuestion(1, "What is new?", (event) => seen.push(event.type), new AbortController().signal);
    expect(seen).toEqual(["status", "sources"]);
  });
});
