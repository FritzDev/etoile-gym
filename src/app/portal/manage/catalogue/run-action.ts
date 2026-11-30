import { leaveWithoutAccess } from "@/components/leave-without-access";
import { refusalMessage } from "@/lib/catalogue/messages";

// Calls a catalogue action the way the forms do: a request that never answered
// becomes the generic failure, and losing access leaves the screen. The status
// reaches the caller's own handling; nothing is shown when the page is leaving.
export async function runAction<T extends { status: string }>(
  call: () => Promise<T>,
  handle: (result: T) => void,
  fail: (message: string) => void,
) {
  let result: T;
  try {
    result = await call();
  } catch {
    fail(refusalMessage("failed"));
    return;
  }
  if (leaveWithoutAccess(result.status)) {
    return;
  }
  handle(result);
}
