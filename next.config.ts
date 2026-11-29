import type { NextConfig } from "next";
import { parseEnv } from "./src/lib/env.ts";

// Stops dev, build and start when the environment is invalid.
parseEnv(process.env);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // Git worktrees live inside the main checkout, which has its own lockfile.
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
