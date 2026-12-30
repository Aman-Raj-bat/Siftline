import type { Metadata } from "next";

import { AboutView } from "@/components/views/about";

export const metadata: Metadata = { title: "What is Siftline" };

export default function Page() {
  return <AboutView />;
}
