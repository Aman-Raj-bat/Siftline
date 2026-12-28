import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page reads live data from the local API in the browser, so pages are plain
  // static shells and need no server-side caching features.
  output: "standalone",
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
