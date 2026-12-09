import { parseE2eEnv } from "../../src/lib/core/env.ts";

// The address of the app under test. The Playwright config starts the server
// here and the test helpers build links with the same origin, so they cannot
// disagree. `E2E_PORT` gives a worktree a private port; 3100 is not `pnpm dev`'s
// 3000, so a running development server is never tested by mistake.
export function e2eAppUrl(
  source: Record<string, string | undefined> = process.env,
) {
  const { E2E_PORT } = parseE2eEnv(source);
  return `http://localhost:${E2E_PORT}`;
}
