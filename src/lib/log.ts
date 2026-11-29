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

// For messages written by a library, which may quote a request. Keeps the first
// line and removes what looks like an address, an email, a token or a hash.
export function safeLogLine(message: string) {
  const [firstLine = ""] = message.trim().split("\n");
  return firstLine
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "<url>")
    .replace(/[^\s@"'`]+@[^\s@"'`]+/g, "<email>")
    .replace(/[A-Za-z0-9+/=_:-]{24,}/g, "<redacted>")
    .slice(0, 200);
}
