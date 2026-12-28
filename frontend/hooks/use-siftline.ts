"use client";

/** Data hooks. Components never build URLs or cache keys themselves. */

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { toast } from "@/components/toast";

import { api, ApiError, type Params, SHARED } from "@/lib/api";
import type {
  AiStatus, AppSettings, Dashboard, Interpretation, Item, ItemDetail, Job, Notification, Page, ResearchSession,
  ResearchSessionDetail, SearchResults, Source, SourceInput, SystemStatus, TopicCount, TrendReport,
} from "@/types/api";

export const showError = (error: unknown) =>
  toast.error(error instanceof ApiError ? error.message : "Something went wrong. Try again.");

export const useDashboard = (days: number) =>
  useQuery({
    queryKey: ["dashboard", days],
    queryFn: () => api.get<Dashboard>("/dashboard", { params: { days } }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

export const useSystem = () =>
  useQuery({
    queryKey: ["system"],
    queryFn: () => api.get<SystemStatus>("/system/status"),
    refetchInterval: (query) => (query.state.data?.active_jobs ? 2_000 : 15_000),
  });

export const useAiStatus = () =>
  useQuery({
    queryKey: ["ai"],
    queryFn: () => api.get<AiStatus>("/ai/status"),
    refetchInterval: (query) => {
      const queue = query.state.data?.queue;
      return queue && queue.queued + queue.processing > 0 ? 4_000 : 15_000;
    },
  });

export const useNotifications = () =>
  useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get<Notification[]>("/system/notifications"),
    refetchInterval: 30_000,
  });

export const useTopics = () =>
  useQuery({ queryKey: ["topics"], queryFn: () => api.get<TopicCount[]>("/topics"), staleTime: 60_000 });

export const useSources = () =>
  useQuery({
    queryKey: ["sources"],
    queryFn: () => api.get<Source[]>("/sources"),
    refetchInterval: (query) => (query.state.data?.some((s) => s.active_job) ? 2_000 : 30_000),
  });

export const useJobs = (params: { source_id?: number; page?: number; page_size?: number }) =>
  useQuery({
    queryKey: ["jobs", params],
    queryFn: () => api.get<Page<Job>>("/collection/jobs", { params }),
    placeholderData: keepPreviousData,
    refetchInterval: 5_000,
  });

export const useContent = (params: Params) =>
  useQuery({
    queryKey: ["content", params],
    queryFn: () => api.get<Page<Item>>("/content", { params }),
    placeholderData: keepPreviousData,
  });

export const useSaved = (params: Params) =>
  useQuery({
    queryKey: ["saved", params],
    queryFn: () => api.get<Page<Item>>("/saved", { params }),
    placeholderData: keepPreviousData,
  });

export const useSearch = (params: Params & { q: string }) =>
  useQuery({
    queryKey: ["search", params],
    queryFn: ({ signal }) => api.get<SearchResults>("/search", { params, signal }),
    placeholderData: keepPreviousData,
    enabled: params.q.trim().length > 0,
  });

export const useItem = (id: number) =>
  useQuery({
    queryKey: ["item", id],
    queryFn: () => api.get<ItemDetail>(`/content/${id}`),
    refetchInterval: (query) =>
      ["queued", "processing"].includes(query.state.data?.ai_status ?? "") ? 2_000 : false,
  });

/** What a list already knows about an item, so its page can open with the title in place. */
export function useItemPreview(id: number): Item | undefined {
  const client = useQueryClient();
  return useMemo(() => {
    for (const key of ["content", "search", "saved"]) {
      for (const [, page] of client.getQueriesData<Page<Item>>({ queryKey: [key] })) {
        const found = page?.items.find((item) => item.id === id);
        if (found) return found;
      }
    }
    for (const [, board] of client.getQueriesData<Dashboard>({ queryKey: ["dashboard"] })) {
      const found = [...(board?.top ?? []), ...(board?.latest ?? [])].find((item) => item.id === id);
      if (found) return found;
    }
  }, [client, id]);
}

export const useTrends = (params: Params) =>
  useQuery({
    queryKey: ["trends", params],
    queryFn: () => api.get<TrendReport>("/trends", { params }),
    placeholderData: keepPreviousData,
  });

export const useInterpretation = () =>
  useMutation({
    mutationFn: (params: Params) => api.post<Interpretation>("/trends/interpretation", { params }),
    onError: showError,
  });

export const useSettings = () =>
  useQuery({ queryKey: ["settings"], queryFn: () => api.get<AppSettings>("/settings") });

export const useSessions = () =>
  useQuery({ queryKey: ["sessions"], queryFn: () => api.get<ResearchSession[]>("/research/sessions") });

export const useSession = (id: number | null) =>
  useQuery({
    queryKey: ["session", id],
    queryFn: () => api.get<ResearchSessionDetail>(`/research/sessions/${id}`),
    enabled: id !== null,
  });

/** Queries that show collected items, refreshed whenever items change. */
export const CONTENT_KEYS = [
  "content", "saved", "search", "item", "dashboard", "trends", "topics", "sources", "jobs", "ai", "system", "notifications",
];

export function useRefresh() {
  const client = useQueryClient();
  return (keys: string[] = CONTENT_KEYS) =>
    Promise.all(keys.map((key) => client.invalidateQueries({ queryKey: [key] })));
}

export function useToggleSaved() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (item: Pick<Item, "id" | "saved">) =>
      item.saved ? api.delete(`/saved/${item.id}`) : api.put(`/saved/${item.id}`),
    onSuccess: (_, item) => {
      toast.success(item.saved ? "Removed from saved items" : "Saved");
      return refresh(["content", "saved", "search", "item", "dashboard", "system"]);
    },
    onError: showError,
  });
}

/** Opening an item marks it read. It happens quietly: a shared view may not change anything. */
export function useMarkRead(item: Pick<Item, "id" | "read"> | undefined) {
  const client = useQueryClient();
  const id = item && !item.read ? item.id : null;
  useEffect(() => {
    if (id === null || SHARED) return;
    api.put(`/content/${id}/read`).then(() => {
      client.setQueryData<ItemDetail>(["item", id], (old) => old && { ...old, read: true });
      for (const key of ["system", "content", "search", "saved", "dashboard"]) void client.invalidateQueries({ queryKey: [key] });
    }).catch(() => {});
  }, [id, client]);
}

export function useSaveNote() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: string }) => api.put(`/content/${id}/note`, { body: { body } }),
    onSuccess: (_, { body }) => {
      toast.success(body.trim() ? "Note saved" : "Note removed");
      return refresh(["content", "saved", "item"]);
    },
    onError: showError,
  });
}

export function useAnalyse() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: number) => api.post(`/ai/analyse/${id}`),
    onSuccess: () => refresh(["item", "ai", "content"]),
    onError: showError,
  });
}

export function useQueueAnalysis() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (limit: number) => api.post<{ queued: number }>("/ai/queue", { body: { limit } }),
    onSuccess: ({ queued }) => {
      if (queued) toast.success(`Analysing ${queued} ${queued === 1 ? "item" : "items"} in the background`);
      else toast.info("Everything with enough text has been analysed");
      return refresh(["ai", "content"]);
    },
    onError: showError,
  });
}

export function useCollect() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (sourceId?: number) =>
      api.post<{ queued: number; already_running: number }>(
        sourceId ? `/sources/${sourceId}/collect` : "/collection/run",
      ),
    onSuccess: ({ queued }) => {
      if (queued) toast.success(queued === 1 ? "Collection started" : `Collecting from ${queued} sources`);
      else toast.info("Collection is already running");
      return refresh(["sources", "jobs", "system", "dashboard"]);
    },
    onError: showError,
  });
}

export function useSourceMutations() {
  const refresh = useRefresh();
  const done = () => refresh();
  return {
    create: useMutation({
      mutationFn: (body: SourceInput) => api.post<Source>("/sources", { body }),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: number } & Partial<SourceInput>) =>
        api.patch<Source>(`/sources/${id}`, { body }),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: ({ id, deleteItems }: { id: number; deleteItems: boolean }) =>
        api.delete<{ message: string }>(`/sources/${id}`, { params: { delete_items: deleteItems } }),
      onSuccess: ({ message }) => {
        toast.success(message);
        return done();
      },
      onError: showError,
    }),
  };
}

export function useSaveSettings() {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: Partial<AppSettings>) => api.patch<AppSettings>("/settings", { body }),
    onSuccess: (data) => {
      client.setQueryData(["settings"], data);
      toast.success("Settings saved");
      return refresh(["ai", "system", "notifications"]);
    },
    onError: showError,
  });
}
