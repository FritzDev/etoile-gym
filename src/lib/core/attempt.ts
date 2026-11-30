// Runs the database work of a Server Action. A failure is logged by kind and
// answered as a refusal, never thrown at the browser. Server only.
import { logError } from "@/lib/core/log";

export async function attempt<T>(
  context: string,
  work: () => Promise<T>,
): Promise<T | { status: "failed" }> {
  try {
    return await work();
  } catch (error) {
    logError(context, error);
    return { status: "failed" };
  }
}
