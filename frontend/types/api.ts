/** Shapes returned by the Siftline API. Mirrors backend/app/schemas. */

export type SourceType = "rss" | "github" | "hackernews" | "arxiv";
export type ContentType = "article" | "story" | "repository" | "paper";
export type AiItemStatus = "pending" | "queued" | "processing" | "completed" | "failed" | "skipped";

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface TopicRef {
  slug: string;
  name: string;
}

export interface TopicCount extends TopicRef {
  description: string;
  count: number;
}

export interface Item {
  id: number;
  title: string;
  url: string;
  source_id: number | null;
  source_name: string;
  source_type: SourceType;
  content_type: ContentType;
  author: string | null;
  published_at: string | null;
  collected_at: string;
  excerpt: string;
  keywords: string[];
  topics: TopicRef[];
  extra: Record<string, unknown>;
  saved: boolean;
  saved_at: string | null;
  read: boolean;
  note: { body: string; updated_at: string } | null;
  ai_status: AiItemStatus;
  short_summary: string | null;
  relevance_score: number | null;
}

export interface Summary {
  short_summary: string;
  detailed_summary: string;
  key_takeaways: string[];
  keywords: string[];
  entities: { name: string; type: string }[];
  relevance_score: number;
  model: string;
  duration_ms: number;
  input_truncated: boolean;
  generated_at: string;
}

export interface ItemDetail extends Item {
  content: string;
  summary: Summary | null;
  ai_error: string | null;
  analysable: boolean;
  related: Item[];
}

export interface TextPart {
  text: string;
  match: boolean;
}

export interface SearchHit extends Item {
  title_parts: TextPart[];
  snippet_parts: TextPart[];
}

export interface SearchResults extends Page<SearchHit> {
  engine: "fts5" | "basic";
  took_ms: number;
}

export interface Source {
  id: number;
  name: string;
  type: SourceType;
  url: string;
  config: Record<string, unknown>;
  enabled: boolean;
  interval_minutes: number;
  created_at: string;
  last_run_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  next_run_at: string | null;
  item_count: number;
  active_job: "queued" | "running" | null;
}

export interface SourceInput {
  name: string;
  type: SourceType;
  url: string;
  config: Record<string, unknown>;
  enabled: boolean;
  interval_minutes: number;
}

export interface Job {
  id: number;
  source_id: number | null;
  source_name: string;
  source_type: SourceType;
  trigger: "manual" | "scheduled";
  status: "queued" | "running" | "succeeded" | "failed";
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  fetched: number;
  created: number;
  updated: number;
  duplicates: number;
  invalid: number;
  error: string | null;
}

export interface DayCount {
  date: string;
  count: number;
}

export interface TopicTrend extends TopicRef {
  count: number;
  previous: number;
  change: number;
  change_percent: number | null;
}

export interface Dashboard {
  days: number;
  stats: {
    total_items: number;
    new_items: number;
    previous_new_items: number;
    active_sources: number;
    total_sources: number;
    topics_found: number;
    analysed_items: number;
    saved_items: number;
  };
  top: Item[];
  kinds: { kind: ContentType; collected: number; read: number; top: number }[];
  pipeline: { key: string; label: string; count: number; detail: string }[];
  trending: TopicTrend[];
  trending_note: string | null;
  latest: Item[];
  activity: DayCount[];
  insights: Item[];
  source_activity: {
    id: number;
    name: string;
    type: SourceType;
    new_items: number;
    last_success_at: string | null;
    last_error: string | null;
  }[];
  recent_jobs: Job[];
}

export interface TrendReport {
  window: {
    days: number;
    start: string;
    end: string;
    previous_start: string;
    oldest_collected_at: string | null;
    comparison_reliable: boolean;
    note: string | null;
  };
  total: number;
  previous_total: number;
  topics: TopicTrend[];
  timeline: { dates: string[]; series: (TopicRef & { points: number[] })[] };
  keywords: { keyword: string; count: number; previous: number }[];
  sources: { source_id: number | null; name: string; type: SourceType; count: number; previous: number }[];
  published: DayCount[];
  published_previous: DayCount[];
  collected: DayCount[];
}

export interface Interpretation {
  text: string;
  caveat: string;
  model: string;
  generated_at: string;
}

export interface AiStatus {
  state: "ready" | "model_missing" | "offline" | "disabled";
  message: string;
  version: string | null;
  active_model: string | null;
  primary_model: string;
  fallback_model: string;
  primary_installed: boolean;
  fallback_installed: boolean;
  models: { name: string; size_bytes: number; parameters: string | null }[];
  loaded: { name: string; size_bytes: number; gpu_percent: number }[];
  busy: boolean;
  queue: Record<AiItemStatus, number>;
}

export interface SystemStatus {
  version: string;
  demo: boolean;
  database: string;
  database_bytes: number;
  search_engine: string;
  scheduler_running: boolean;
  collection_enabled: boolean;
  next_collection_at: string | null;
  active_jobs: number;
  items: number;
  unread: number;
  saved: number;
}

export interface AppSettings {
  ai_enabled: boolean;
  ai_model: string;
  ai_fallback_model: string;
  ai_auto_analyse: boolean;
  ai_batch_size: number;
  ai_batch_interval_minutes: number;
  interests: string;
  collection_enabled: boolean;
  default_interval_minutes: number;
}

export interface Notification {
  id: string;
  level: "info" | "success" | "error";
  title: string;
  detail: string;
  href: string;
  created_at: string;
}

export interface Sections {
  facts: { text: string; sources: number[]; unverified_numbers: string[] }[];
  interpretation: string;
  gaps: string;
}

export interface Citation {
  marker: number;
  content_id: number | null;
  title: string;
  source_name: string;
  url: string;
  published_at: string | null;
  snippet: string;
}

export interface ResearchMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  kind: "answer" | "evidence" | "insufficient";
  sections: Sections | null;
  model: string | null;
  evidence_count: number;
  duration_ms: number;
  created_at: string;
  citations: Citation[];
}

export interface ResearchSession {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ResearchSessionDetail extends ResearchSession {
  messages: ResearchMessage[];
}

export type ResearchEvent =
  | { type: "question"; message: ResearchMessage }
  | { type: "sources"; count: number; titles: string[] }
  | { type: "status"; text: string }
  | { type: "partial"; sections: Sections }
  | { type: "answer"; message: ResearchMessage }
  | { type: "error"; message: string };
