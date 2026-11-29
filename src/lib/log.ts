// Also loaded by scripts run with Node.

// An error's message, stack or fields can carry query values, such as a session
// token or a connection string. Logs only say what kind of error happened.
export function describeError(error: unknown) {
  if (!(error instanceof Error)) {
    return "unknown error";
  }
  const { code } = error as { code?: unknown };
  return typeof code === "string" ? `${error.name} (${code})` : error.name;
}

export function logError(context: string, error: unknown) {
  console.error(`${context}: ${describeError(error)}`);
}
