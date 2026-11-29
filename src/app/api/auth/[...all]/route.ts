// A Route Handler because the library needs one. Which requests reach it is
// decided in src/lib/auth-route.ts.
import { handleAuthRequest } from "@/lib/auth-route";

export {
  handleAuthRequest as DELETE,
  handleAuthRequest as GET,
  handleAuthRequest as PATCH,
  handleAuthRequest as POST,
  handleAuthRequest as PUT,
};
