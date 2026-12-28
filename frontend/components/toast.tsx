"use client";

import { useToast, type ToastOptions } from "@astryxdesign/core/Toast";
import { useEffect } from "react";

type Show = (options: ToastOptions) => () => void;
let show: Show | null = null;

/** Messages can be sent from anywhere, including code that is not a component. */
export const toast = {
  success: (body: string) => { show?.({ body, type: "info" }); },
  info: (body: string) => { show?.({ body, type: "info" }); },
  error: (body: string) => { show?.({ body, type: "error", isAutoHide: true, autoHideDuration: 8000, uniqueID: body }); },
};

export function ToastBridge() {
  const current = useToast();
  useEffect(() => {
    show = current;
    return () => { show = null; };
  }, [current]);
  return null;
}
