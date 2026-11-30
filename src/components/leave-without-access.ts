import { type FlashMessage, flashOnNextPage } from "@/components/flash-toast";

// Loads another page in full, which drops everything the browser kept for the
// account that was signed in.
export function loadWithMessage(path: string, message: FlashMessage) {
  flashOnNextPage(message);
  window.location.assign(path);
}

// What an action answers when the admin has lost access since the page was
// shown. Returns true when this is what happened, and the page is leaving.
export function leaveWithoutAccess(status: string) {
  if (status === "signed-out") {
    loadWithMessage("/sign-in", "session-ended");
    return true;
  }
  if (status === "forbidden") {
    loadWithMessage("/portal", "admin-access-lost");
    return true;
  }
  return false;
}
