import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/states";
import { SearchView } from "@/components/views/search";

export const metadata: Metadata = { title: "Search" };

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <SearchView />
    </Suspense>
  );
}
