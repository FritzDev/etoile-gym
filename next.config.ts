import type { NextConfig } from "next";
import { parseEnv } from "./src/lib/core/env.ts";

// Stops dev, build and start when the environment is invalid.
parseEnv(process.env);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      // The browser shrinks a phone photo under 3.5 MB before it posts it, and
      // the server refuses anything above 4 MB. The host's own limit is about
      // 4.5 MB (docs/DECISIONS.md, 032).
      bodySizeLimit: "4mb",
    },
  },
  // Development logs would otherwise print the arguments of every Server Action,
  // including passwords and activation tokens.
  logging: { serverFunctions: false },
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
