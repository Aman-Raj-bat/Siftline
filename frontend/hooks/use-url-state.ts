"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";

const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};

/** A choice kept in this browser. Storage can be blocked, and then the choice simply lasts for the visit. */
export function useRemembered(key: string) {
  const value = useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } }, () => "");
  const remember = useCallback((next: string) => {
    try { localStorage.setItem(key, next); } catch { return; }
    window.dispatchEvent(new Event("storage"));
  }, [key]);
  return [value, remember] as const;
}

/** Filters live in the URL, so views can be bookmarked, shared and stepped through with Back. */
export function useUrlState() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  const set = useCallback(
    (changes: Record<string, string | number | null>) => {
      const next = new URLSearchParams(search.toString());
      if (!("page" in changes)) next.delete("page"); // a changed filter starts from page one
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, String(value));
      }
      const text = next.toString();
      router.push(text ? `${pathname}?${text}` : pathname, { scroll: "page" in changes });
    },
    [pathname, router, search],
  );

  return {
    get: (key: string) => search.get(key) ?? "",
    page: Math.max(1, Number(search.get("page")) || 1),
    set,
  };
}
