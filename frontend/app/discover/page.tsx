import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/states";
import { DiscoverView } from "@/components/views/discover";

export const metadata: Metadata = { title: "Discover" };

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <DiscoverView />
    </Suspense>
  );
}
