import { expect, test } from "vitest";
import { authClient } from "@/lib/auth/auth-client";

test("offers the two requests the browser sends to Better Auth", () => {
  expect(authClient.signIn.email).toBeTypeOf("function");
  expect(authClient.signOut).toBeTypeOf("function");
});
