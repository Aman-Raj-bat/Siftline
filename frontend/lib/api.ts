/** The only place the frontend talks to the backend. */

import type { ResearchEvent } from "@/types/api";

// Through a shared link (scripts/share.mjs) the API is on the same address as the page.
export const SHARED = typeof window !== "undefined" && window.location.hostname.endsWith(".trycloudflare.com");
export const API_URL = SHARED ? "" : (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type Params = Record<string, string | number | boolean | null | undefined>;

function buildUrl(path: string, params?: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  }
  const text = query.toString();
  return `${API_URL}/api${path}${text ? `?${text}` : ""}`;
}

async function send(method: string, path: string, options: { params?: Params; body?: unknown; signal?: AbortSignal }) {
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.params), {
      method,
      signal: options.signal,
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("The Siftline backend is not responding. Check that it is running.", "offline", 0);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(
      data?.error?.message ?? `The request failed (HTTP ${response.status}).`,
      data?.error?.code ?? "http_error",
      response.status,
    );
  }
  return response;
}

const json =
  (method: string) =>
  async <T>(path: string, options: { params?: Params; body?: unknown; signal?: AbortSignal } = {}): Promise<T> =>
    (await send(method, path, options)).json();

export const api = {
  get: json("GET"),
  post: json("POST"),
  put: json("PUT"),
  patch: json("PATCH"),
  delete: json("DELETE"),
};

/** Ask a research question and receive the answer as it is written (one JSON object per line). */
export async function streamQuestion(
  sessionId: number,
  question: string,
  onEvent: (event: ResearchEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await send("POST", `/research/sessions/${sessionId}/messages`, { body: { question }, signal });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += value ?? "";
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as ResearchEvent);
    if (done) return;
  }
}
