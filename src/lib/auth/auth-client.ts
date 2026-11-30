// Used in the browser, for the two requests that go to Better Auth's own
// endpoints: sign-in, which its rate limit counts, and sign-out.
import { createAuthClient } from "better-auth/client";

export const authClient = createAuthClient();
