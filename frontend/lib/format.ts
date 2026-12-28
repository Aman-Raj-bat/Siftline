import type { ContentType, Item, SourceType } from "@/types/api";

const number = new Intl.NumberFormat("en-GB");
const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });

export const formatNumber = (value: number) => number.format(value);
export const formatCompact = (value: number) => (value < 10_000 ? number.format(value) : compact.format(value));

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "Date unknown";
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Never";
  return new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** "2026-12-01" as "1 Dec". Parsed by hand so the time zone cannot shift the day. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function relativeTime(value: string | null | undefined, now = Date.now()): string {
  if (!value) return "never";
  const seconds = Math.round((now - new Date(value).getTime()) / 1000);
  const ahead = seconds < 0;
  const size = Math.abs(seconds);
  if (size < 45) return ahead ? "in a moment" : "just now";
  const [amount, unit] =
    size < 3600 ? [Math.round(size / 60), "min"]
    : size < 86_400 ? [Math.round(size / 3600), "hr"]
    : size < 86_400 * 30 ? [Math.round(size / 86_400), size < 86_400 * 1.5 ? "day" : "days"]
    : [0, ""];
  if (!unit) return formatDate(value);
  return ahead ? `in ${amount} ${unit}` : `${amount} ${unit} ago`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[index]}`;
}

export function formatInterval(minutes: number): string {
  if (minutes % 1440 === 0) return minutes === 1440 ? "Every day" : `Every ${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? "Every hour" : `Every ${minutes / 60} hours`;
  return `Every ${minutes} min`;
}

export const SOURCE_LABELS: Record<SourceType, string> = {
  rss: "RSS / Atom",
  github: "GitHub",
  hackernews: "Hacker News",
  arxiv: "arXiv",
};

export const CONTENT_LABELS: Record<ContentType, string> = {
  article: "Article",
  story: "Discussion",
  repository: "Code project",
  paper: "Research paper",
};

/** Source-specific facts worth showing next to an item, such as stars or points. */
export function itemFacts(item: Pick<Item, "extra">): string[] {
  const { stars, language, score, comments, categories } = item.extra as {
    stars?: number; language?: string | null; score?: number; comments?: number; categories?: string[];
  };
  const facts: string[] = [];
  if (typeof stars === "number") facts.push(`${formatCompact(stars)} stars`);
  if (language) facts.push(language);
  if (typeof score === "number") facts.push(plural(score, "point"));
  if (typeof comments === "number") facts.push(plural(comments, "comment"));
  if (categories?.length) facts.push(categories.slice(0, 2).join(", "));
  return facts;
}

/** Collected links are validated by the backend; this keeps anything unexpected inert. */
export function safeHref(url: string): string | undefined {
  return /^https?:\/\//i.test(url) ? url : undefined;
}

/** Day presets become a start date for the API. */
export function daysAgo(days: number, now = new Date()): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
}

/** The heading an item is filed under in a feed: "Today", "Yesterday", then the date. */
export function dayHeading(value: string, now = new Date()): string {
  const date = new Date(value);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-GB", {
    weekday: days < 7 ? "long" : undefined, day: "numeric", month: "long",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}
