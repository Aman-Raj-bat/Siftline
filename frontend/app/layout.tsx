import type { Metadata, Viewport } from "next";
import { Suspense } from "react";

import { Providers } from "@/components/providers";
import { AppShell } from "@/components/shell/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Siftline", template: "%s · Siftline" },
  description: "The internet, distilled into insight.",
};

export const viewport: Viewport = { themeColor: "#0c2a21" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>
        <Providers>
          <Suspense>
            <AppShell>{children}</AppShell>
          </Suspense>
        </Providers>
      </body>
    </html>
  );
}
