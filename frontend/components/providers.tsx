"use client";

import { LayerProvider } from "@astryxdesign/core/Layer";
import { LinkProvider } from "@astryxdesign/core/Link";
import { Theme } from "@astryxdesign/core/theme";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { ToastBridge } from "@/components/toast";
import { ApiError } from "@/lib/api";
import { siftlineTheme } from "@/theme/siftline.js";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5_000,
            // A 4xx will not fix itself; a backend that is still starting will.
            retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
          },
        },
      }),
  );
  return (
    <Theme theme={siftlineTheme} mode="dark">
      <LinkProvider component={Link}>
        <LayerProvider>
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
          <ToastBridge />
        </LayerProvider>
      </LinkProvider>
    </Theme>
  );
}
