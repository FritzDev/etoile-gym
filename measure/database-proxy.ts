// Where the counting proxy listens, and the address the app reaches it at: the
// end-to-end database's, on another port.
import { parseE2eEnv } from "../src/lib/core/env.ts";

export function databaseProxy() {
  const { E2E_DATABASE_URL, E2E_PORT } = parseE2eEnv(process.env);
  // Beside the app's own port, so two worktrees that differ there differ here.
  const port = E2E_PORT + 1000;
  const proxied = new URL(E2E_DATABASE_URL);
  proxied.hostname = "127.0.0.1";
  proxied.port = String(port);
  return { port, databaseUrl: E2E_DATABASE_URL, proxiedUrl: proxied.href };
}
