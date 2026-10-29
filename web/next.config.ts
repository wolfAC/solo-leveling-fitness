import type { NextConfig } from "next";

// Static export (docs/PLAN.md → Architecture): all game logic lives in Cloud
// Functions, so `next build` emits a plain `out/` folder served by
// Cloudflare Pages and loaded by the Flutter shell's WebView.
const nextConfig: NextConfig = {
  output: "export",
  // Pages serves `/quests/index.html` for `/quests/`, which keeps deep links
  // working inside the WebView without rewrite rules.
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
