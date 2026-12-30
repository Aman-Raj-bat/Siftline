import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/states";
import { TrendsView } from "@/components/views/trends";

export const metadata: Metadata = { title: "Trends" };

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <TrendsView />
    </Suspense>
  );
}
