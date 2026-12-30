import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/states";
import { ResearchView } from "@/components/views/research";

export const metadata: Metadata = { title: "Research Assistant" };

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ResearchView />
    </Suspense>
  );
}
