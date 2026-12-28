"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/** The one curve used by every movement. The same value is --slide in globals.css. */
const SLIDE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

export const reducedMotion = () =>
  typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What has already been shown in this visit. Drawings and entrances play once, not on every return. */
const played = new Set<string>();

/**
 * Lets a chart draw itself the first time it scrolls into view, and only then.
 * `seen` says when to show the data, `draw` whether it may still be animated.
 */
export function useDrawOnce<T extends Element>(id: string) {
  const ref = useRef<T>(null);
  const [draw, setDraw] = useState(() => !played.has(id) && !reducedMotion());
  const [seen, setSeen] = useState(!draw);
  useEffect(() => {
    const node = ref.current;
    if (!node || seen) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      played.add(id);
      setSeen(true);
    }, { threshold: 0.15 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [id, seen]);
  useEffect(() => {
    if (!seen || !draw) return;
    const timer = setTimeout(() => setDraw(false), 900);
    return () => clearTimeout(timer);
  }, [seen, draw]);
  return { ref, seen, draw };
}

const rowsIn = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>("[data-row]")];

/**
 * Motion for a list whose rows carry data-row={id}.
 *
 * - First time in a visit: the first eight rows rise into place.
 * - When `order` changes (a filter, a sort, a page): kept rows slide to their new place, new rows fade in and
 *   removed rows fade out.
 * - Anything else, such as a background refresh or coming back to the page, moves nothing.
 *
 * Rows are real elements the whole time, so they can be clicked while they move.
 */
export function useRowMotion(id: string, order: string, ready: boolean) {
  const list = useRef<HTMLDivElement>(null);
  const ghosts = useRef<HTMLDivElement>(null);
  const before = useRef<{ order: string; rows: Map<string, { node: HTMLElement; top: number; height: number }> } | null>(null);

  useLayoutEffect(() => {
    const box = list.current;
    if (!box || !ready) return;
    const origin = box.getBoundingClientRect().top;
    const rows = new Map(rowsIn(box).map((node) => {
      const { top, height } = node.getBoundingClientRect();
      return [node.dataset.row!, { node, top: top - origin, height }];
    }));
    const last = before.current;
    before.current = { order, rows };
    if (reducedMotion() || !("animate" in box)) return;

    if (!played.has(id)) {
      if (rows.size === 0) return;
      played.add(id);
      [...rows.values()].slice(0, 8).forEach(({ node }, i) =>
        node.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 200, delay: i * 30, easing: SLIDE, fill: "backwards" }));
      return;
    }
    if (!last || last.order === order) return;

    const visible = (top: number, height: number) => origin + top < window.innerHeight && origin + top + height > 0;
    for (const [key, row] of rows) {
      const old = last.rows.get(key);
      if (!old) {
        if (visible(row.top, row.height)) row.node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: SLIDE });
      } else if (Math.abs(old.top - row.top) > 1 && (visible(old.top, old.height) || visible(row.top, row.height))) {
        row.node.animate([{ transform: `translateY(${old.top - row.top}px)` }, { transform: "none" }], { duration: 240, easing: SLIDE });
      }
    }
    for (const [key, { node, top, height }] of last.rows) {
      if (rows.has(key) || !visible(top, height)) continue;
      const ghost = node.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-row");
      ghost.style.cssText = `position:absolute;left:0;right:0;top:${top}px`;
      ghosts.current?.append(ghost);
      const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-out", fill: "forwards" });
      fade.onfinish = fade.oncancel = () => ghost.remove();
    }
  });
  return { list, ghosts };
}

const ARRIVED = "siftline:page";
/** Tells a waiting Back transition that the page underneath has changed. */
export function pageArrived() {
  window.dispatchEvent(new Event(ARRIVED));
}

/**
 * Back from an item: the heading shrinks into its row again. Next.js does not animate history navigation, so
 * this uses the browser's View Transitions directly. History itself is used, which restores the scroll position.
 */
export function useAnimatedBack(id: number, fallback: string) {
  const router = useRouter();
  return useCallback(() => {
    if (window.history.length <= 1) return router.push(fallback);
    if (!("startViewTransition" in document) || reducedMotion()) return router.back();
    const named: HTMLElement[] = [];
    const name = (selector: string, value: string) => {
      const node = document.querySelector<HTMLElement>(selector);
      const box = node?.getBoundingClientRect();
      // A heading that is off screen would fly in from nowhere.
      if (!node || !box || box.bottom < 0 || box.top > window.innerHeight) return false;
      node.style.viewTransitionName = value;
      named.push(node);
      return true;
    };
    const title = `[data-title="${id}"]`;
    name("[data-page]", "page");
    name(title, "item-title");
    const transition = document.startViewTransition(async () => {
      const arrived = new Promise<void>((resolve) => {
        window.addEventListener(ARRIVED, () => resolve(), { once: true });
        setTimeout(resolve, 500);
      });
      router.back();
      await arrived;
      name("[data-page]", "page");
      // The scroll position comes back a moment after the page does. Frames are paused here, so use a timer.
      for (let tries = 0; tries < 8 && !name(title, "item-title"); tries++) await new Promise((resolve) => setTimeout(resolve, 15));
    });
    const clear = () => named.forEach((node) => { node.style.viewTransitionName = ""; });
    transition.finished.then(clear, clear);
  }, [router, id, fallback]);
}
