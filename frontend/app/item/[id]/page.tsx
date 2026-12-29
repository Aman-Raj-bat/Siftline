import type { Metadata } from "next";

import { ItemView } from "@/components/views/item";

export const metadata: Metadata = { title: "Item" };

// No loading fallback: it would show for a moment and break the link between a clicked title and this heading.
export default function Page() {
  return <ItemView />;
}
