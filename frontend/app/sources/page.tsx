import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/states";
import { SourcesView } from "@/components/views/sources";

export const metadata: Metadata = { title: "Sources" };

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <SourcesView />
    </Suspense>
  );
}
