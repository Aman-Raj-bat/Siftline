import { LayerProvider } from "@astryxdesign/core/Layer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { vi } from "vitest";

import { ToastBridge } from "@/components/toast";
import type { AiStatus, Item, SearchHit } from "@/types/api";

/** An in-memory address bar standing in for the Next.js router. */
let current = "/";
const listeners = new Set<() => void>();
const go = (href: string) => {
  current = href.startsWith("?") ? current.split("?")[0] + href : href;
  listeners.forEach((notify) => notify());
};
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};
const useLocation = () => useSyncExternalStore(subscribe, () => current, () => current);

export const navigation = { go, get url() { return current; }, reset: () => { current = "/"; } };
const router = { push: go, replace: go, back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() };
export const navigationMock = {
  useRouter: () => router,
  usePathname: () => useLocation().split("?")[0],
  useSearchParams: () => new URLSearchParams(useLocation().split("?")[1] ?? ""),
  useParams: () => ({ id: current.split("/")[2]?.split("?")[0] }),
};

type Reply = unknown | ((url: URL, init?: RequestInit) => unknown);

/** Answers API calls by "METHOD /path". Return a Response to control the status. */
export function mockApi(routes: Record<string, Reply>) {
  const calls: { method: string; path: string; query: URLSearchParams; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const path = url.pathname.replace(/^\/api/, "");
    calls.push({ method, path, query: url.searchParams, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const route = { ...DEFAULTS, ...routes }[`${method} ${path}`];
    if (route === undefined) return Response.json({ error: { code: "not_found", message: `No mock for ${method} ${path}` } }, { status: 404 });
    const reply = typeof route === "function" ? await route(url, init) : route;
    return reply instanceof Response ? reply : Response.json(reply);
  });
  return calls;
}

export const aiStatus = (overrides: Partial<AiStatus> = {}): AiStatus => ({
  state: "ready", message: "qwen3:4b is ready.", version: "0.40.25", models: [{ name: "qwen3:4b" }], loaded: [],
  primary_model: "qwen3:4b", fallback_model: "qwen3:1.7b", active_model: "qwen3:4b",
  queue: { pending: 0, queued: 0, processing: 0, completed: 0, failed: 0, skipped: 0 },
  ...overrides,
}) as AiStatus;

const DEFAULTS: Record<string, Reply> = {
  "GET /ai/status": () => aiStatus(),
  "GET /system/status": { version: "1.0.0", items: 5, unread: 3, saved: 0, active_jobs: 0, next_collection_at: null, demo: false },
  "GET /sources": [], "GET /topics": [], "GET /research/sessions": [],
};

export const item = (overrides: Partial<Item> = {}): SearchHit => ({
  id: 1, title: "A small language model", url: "https://example.com/post", source_id: 1, source_name: "Example Blog",
  source_type: "rss", content_type: "article", author: "Ada", published_at: "2026-12-20T10:00:00Z",
  collected_at: "2026-12-21T10:00:00Z", excerpt: "What it can do.", keywords: ["models"], topics: [{ slug: "ai-agents", name: "AI Agents" }],
  extra: {}, saved: false, saved_at: null, read: false, note: null, ai_status: "pending", short_summary: null, relevance_score: null,
  title_parts: [{ text: "A small ", match: false }, { text: "language", match: true }, { text: " model", match: false }],
  snippet_parts: [], ...overrides,
}) as SearchHit;

export const page = <T,>(items: T[], extra = {}) => ({ items, total: items.length, page: 1, page_size: 20, ...extra });

export function renderApp(ui: React.ReactElement, url = "/") {
  navigation.go(url);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><LayerProvider>{ui}<ToastBridge /></LayerProvider></QueryClientProvider>);
}
