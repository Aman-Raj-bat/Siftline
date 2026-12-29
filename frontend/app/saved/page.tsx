import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/states";
import { SavedView } from "@/components/views/saved";

export const metadata: Metadata = { title: "Saved Items" };

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <SavedView />
    </Suspense>
  );
}
