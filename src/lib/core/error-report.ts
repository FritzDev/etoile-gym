// What an error report may carry (docs/DECISIONS.md, 073): the kind of error
// and the route, never more. An error's message, a request's URL, cookies and
// headers, breadcrumbs and console output can hold a session token, an
// activation link, an email or a connection string, so this module reduces a
// Sentry event to a whitelist: the exception's type (the same kind
// `describeError` logs), scrubbed stack frames, and a route without its query
// string or fragment. What it cannot clean, it drops: the whole event, or the
// field that fails.
//
// Pure on purpose: the Sentry SDK is only wired in `instrumentation.ts`,
// `sentry.server.config.ts` and `instrumentation-client.ts`, and these
// functions are what the tests pin down.

// The subset of a Sentry error event that is read. Everything not declared
// here is ignored, and nothing undeclared is ever copied to what is sent.
export type RawErrorEvent = {
  event_id?: unknown;
  timestamp?: unknown;
  platform?: unknown;
  environment?: unknown;
  sdk?: unknown;
  level?: unknown;
  exception?: unknown;
  message?: unknown;
  request?: unknown;
  transaction?: unknown;
  contexts?: unknown;
  breadcrumbs?: unknown;
  extra?: unknown;
  user?: unknown;
};

type RawExceptionValue = {
  type?: unknown;
  stacktrace?: unknown;
};

type RawFrame = {
  filename?: unknown;
  function?: unknown;
  lineno?: unknown;
  colno?: unknown;
  in_app?: unknown;
};

type RawNextjsContext = {
  router_path?: unknown;
  route_type?: unknown;
};

export type CleanFrame = {
  filename?: string;
  function?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
};

export type CleanExceptionValue = {
  type: string;
  stacktrace?: { frames: CleanFrame[] };
};

// What the SDK is allowed to send: the shape of `scrubErrorEvent`'s result.
export type ScrubbedErrorEvent = {
  event_id?: string;
  timestamp?: unknown;
  platform?: string;
  environment?: string;
  sdk?: unknown;
  level?: string;
  exception: { values: CleanExceptionValue[] };
  tags: {
    route?: string;
    route_pattern?: string;
    route_type?: string;
  };
  transaction?: string;
};

// An error name, or a function name in a frame: identifier characters only,
// never a space. A thrown string or a hash is not an error kind, and fails
// this.
const identifierText = /^[\p{L}\p{N}_.:-]{1,120}$/u;

// A route as the app writes it: a path with parameter brackets, no query
// string (which can carry values) and no fragment (which carries the
// activation token, docs/DECISIONS.md, 025).
const routeText = /^\/[A-Za-z0-9_.\-/[\]]{0,199}$/;

// A script address, as a stack frame writes it: query string and fragment
// removed before this is applied. Turbopack names its server chunks with
// brackets (`.next/server/chunks/ssr/[root-of-the-server]__….js`,
// `…_[id]_page_actions_….js`, `[turbopack]_runtime.js`), and V8 names an
// unknown frame `<anonymous>`, so brackets and angle brackets are kept. A
// route group keeps its parentheses in a chunk's name
// (`src_app_(auth)_sign-in_….js`).
const frameText = /^[\p{L}\p{N}_:./~@+[\]()<>-]{1,500}$/u;

// A function name, as a stack frame writes it. Source names only: no
// character of an address, a token or a connection string. V8 writes a method
// called under another name `Object.run [as callback]`, and a private one
// `Store.#read`.
const frameFunctionText = /^[\p{L}\p{N}_$.: <>/*[\]#-]{1,200}$/u;

// The name the Sentry SDK gives a function that has none. Most stacks hold
// one: refusing it would drop nearly every stack.
const unknownFunctionName = "?";

const lowercaseWord = /^[a-z]{1,20}$/;

// The shapes of what must never leave: an email address, a URL with
// credentials, a database or other connection URL.
const emailShape = /[A-Za-z0-9_.-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]+/;
const credentialsUrlShape = /[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s/?#]*:[^\s/?#@]*@/;
const connectionUrlShape =
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|ftp):\/\//i;

// A name that mixes letters and digits over a long run is data, not a kind of
// error: a session token, a uuid, a hash. Long CamelCase names stay allowed.
// Stack frame file names never get this test: a bundler's chunk names are
// exactly such runs, and carry no user data; their cleaning strips query
// strings and fragments instead.
function looksLikeData(text: string): boolean {
  return (
    /\d/.test(text) && /[A-Za-z]/.test(text) && /[A-Za-z0-9]{16,}/.test(text)
  );
}

export function holdsPrivateShape(text: string): boolean {
  return (
    emailShape.test(text) ||
    credentialsUrlShape.test(text) ||
    connectionUrlShape.test(text)
  );
}

// A stack frame's file name is a path or a chunk address, never prose, and
// pnpm writes package versions into it (`node_modules/.pnpm/next@16.5.2_…`,
// which the email shape mistakes for an address): only the URL shapes are
// checked there, after the query string and fragment are stripped. The
// function name beside it, and every route, still get the email check.
function holdsPrivateShapeInFrameFilename(text: string): boolean {
  return credentialsUrlShape.test(text) || connectionUrlShape.test(text);
}

// A route, a transaction name or any kept text, minus what must not leave.
export function cleanRoutePath(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const path = value.split(/[?#]/, 1)[0] ?? value;
  if (!routeText.test(path) || holdsPrivateShape(path)) {
    return undefined;
  }
  return path;
}

export function cleanErrorKind(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  if (!identifierText.test(value) || looksLikeData(value)) {
    return undefined;
  }
  return value;
}

function cleanWord(value: unknown): string | undefined {
  return typeof value === "string" && lowercaseWord.test(value)
    ? value
    : undefined;
}

// An error without a stack, or an inline script, gives a browser frame the
// page's own address as its file name, with the row that was open or whatever
// was typed. The route already says which page it was, so only a script keeps
// its address.
const webAddress = /^(?:https?|app):\/\//i;
const scriptFile = /\.[cm]?js$/;

function cleanFrameFilename(value: string): string {
  const filename = value.split(/[?#]/, 1)[0] ?? value;
  return webAddress.test(filename) && !scriptFile.test(filename)
    ? "<anonymous>"
    : filename;
}

function cleanFrame(raw: RawFrame): CleanFrame | undefined {
  const filename =
    typeof raw.filename === "string"
      ? cleanFrameFilename(raw.filename)
      : undefined;
  if (
    filename !== undefined &&
    (!frameText.test(filename) || holdsPrivateShapeInFrameFilename(filename))
  ) {
    return undefined;
  }
  const fn =
    typeof raw.function === "string" &&
    (raw.function === unknownFunctionName ||
      (frameFunctionText.test(raw.function) &&
        !looksLikeData(raw.function) &&
        !holdsPrivateShape(raw.function)))
      ? raw.function
      : undefined;
  if (raw.function !== undefined && fn === undefined) {
    return undefined;
  }
  return {
    filename,
    function: fn,
    lineno: typeof raw.lineno === "number" ? raw.lineno : undefined,
    colno: typeof raw.colno === "number" ? raw.colno : undefined,
    in_app: typeof raw.in_app === "boolean" ? raw.in_app : undefined,
  };
}

function cleanException(
  raw: RawExceptionValue,
): CleanExceptionValue | undefined {
  const type = cleanErrorKind(raw.type);
  if (type === undefined) {
    return undefined;
  }
  const stacktrace = raw.stacktrace as { frames?: unknown } | null | undefined;
  const frames = Array.isArray(stacktrace?.frames)
    ? (stacktrace?.frames as RawFrame[])
    : [];
  const cleanFrames = frames
    .map((frame) => cleanFrame(frame))
    .filter((frame): frame is CleanFrame => frame !== undefined);
  // One frame that cannot be clean drops the whole stack: a partial stack
  // would point at the wrong code.
  const cleaned =
    cleanFrames.length === frames.length && cleanFrames.length > 0
      ? { frames: cleanFrames }
      : undefined;
  return cleaned === undefined ? { type } : { type, stacktrace: cleaned };
}

function routeFromRequest(request: unknown): string | undefined {
  const url = (request as { url?: unknown } | null)?.url;
  if (typeof url !== "string") {
    return undefined;
  }
  try {
    const path = cleanRoutePath(new URL(url).pathname);
    return path === undefined ? undefined : toKnownRoute(path);
  } catch {
    return undefined;
  }
}

// A browser page path carries the row that was open
// (`/portal/manage/accounts/<id>`): the ids are the app's uuid v7 rows
// (prisma/schema.prisma), and the route is reported with the pattern's
// placeholder instead, so no report names the row (docs/DECISIONS.md,
// 073). Any other segment that is not one of the app's own was typed or
// pasted, and can hold a name or a token: it becomes `[unknown]`.
const rowIdSegment =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The folder names of src/app, as a route writes them. A test fails when a
// new folder is missing here.
export const routeSegments: ReadonlySet<string> = new Set([
  "[...all]",
  "[id]",
  "[key]",
  "[size]",
  "accounts",
  "activate",
  "api",
  "auth",
  "basket",
  "booking-window",
  "catalogue",
  "categories",
  "colours",
  "database",
  "guide",
  "health",
  "images",
  "losses",
  "manage",
  "new",
  "photos",
  "portal",
  "reservations",
  "sign-in",
  "teams",
]);

function toKnownRoute(path: string): string {
  return path
    .split("/")
    .map((segment) => {
      if (segment === "" || routeSegments.has(segment)) {
        return segment;
      }
      return rowIdSegment.test(segment) ? "[id]" : "[unknown]";
    })
    .join("/");
}

// The server's onRequestError tags the event with the route *pattern*
// (`/portal/catalogue/[id]`) through the "nextjs" context, which says where
// the error happened without naming the row that was open.
function routePatternFromContexts(contexts: unknown): {
  route_pattern?: string;
  route_type?: string;
} {
  const nextjs = (contexts as { nextjs?: RawNextjsContext } | null)?.nextjs;
  const pattern = cleanRoutePath(nextjs?.router_path);
  const type = cleanWord(nextjs?.route_type);
  return {
    ...(pattern !== undefined ? { route_pattern: pattern } : {}),
    ...(type !== undefined ? { route_type: type } : {}),
  };
}

function routeFromTransaction(transaction: unknown): string | undefined {
  if (typeof transaction !== "string") {
    return undefined;
  }
  // The server names the transaction "GET /portal/catalogue/[id]": the method
  // is dropped, the route pattern is kept. A browser names the page's path,
  // whose row ids become the placeholder.
  const match = /^[A-Z]+ (\S+)$/.exec(transaction);
  const path =
    match === null ? cleanRoutePath(transaction) : cleanRoutePath(match[1]);
  return path === undefined ? undefined : toKnownRoute(path);
}

// Reduces a Sentry error event to what may be sent. Returns null to drop the
// event: when it holds no exception (a message, a log, a transaction), or when
// a part of it cannot be cleaned.
export function scrubErrorEvent(
  event: RawErrorEvent,
): ScrubbedErrorEvent | null {
  const rawValues = (event.exception as { values?: unknown } | null)?.values;
  if (!Array.isArray(rawValues) || rawValues.length === 0) {
    return null;
  }
  const values = (rawValues as (RawExceptionValue | null | undefined)[])
    .filter((value) => value !== null && value !== undefined)
    .map((value) => cleanException(value));
  if (values.length === 0 || values.includes(undefined)) {
    return null;
  }
  const fromContexts = routePatternFromContexts(event.contexts);
  // The route pattern, when the server's onRequestError recorded one, says
  // where the error happened without naming the row that was open; the
  // browser's page path follows, then the transaction name.
  const route =
    fromContexts.route_pattern ??
    routeFromRequest(event.request) ??
    routeFromTransaction(event.transaction);
  const transaction = routeFromTransaction(event.transaction);
  return {
    event_id: typeof event.event_id === "string" ? event.event_id : undefined,
    timestamp: event.timestamp,
    platform: typeof event.platform === "string" ? event.platform : undefined,
    environment:
      typeof event.environment === "string" &&
      /^[A-Za-z0-9_-]{1,50}$/.test(event.environment)
        ? event.environment
        : undefined,
    sdk: event.sdk,
    level: cleanWord(event.level),
    exception: { values: values as CleanExceptionValue[] },
    tags: { ...fromContexts, ...(route !== undefined ? { route } : {}) },
    ...(transaction !== undefined ? { transaction } : {}),
  };
}

// The key repeated identical errors share: the kind, the route pattern and
// the stack. The browser's page path never enters it: the same bug on many
// rows of one page is one fingerprint — one per-page cap — not one per row,
// and a report's key never names the row that was open
// (docs/DECISIONS.md, 073).
export function errorReportFingerprint(event: ScrubbedErrorEvent): string {
  const frames = event.exception.values
    .flatMap((value) => value.stacktrace?.frames ?? [])
    .map(
      (frame) =>
        `${frame.filename ?? ""}:${frame.function ?? ""}:${frame.lineno ?? ""}`,
    )
    .join("|");
  return `${event.exception.values.map((value) => value.type).join(",")}|${
    event.tags.route_pattern ?? ""
  }|${frames}`.slice(0, 500);
}

// Up to `max` events per fingerprint in one browser page. A bug that fires on
// every render must not spend a month of quota in a day
// (docs/DECISIONS.md, 073).
export function createErrorReportLimiter(
  max: number,
): (fingerprint: string) => boolean {
  const sent = new Map<string, number>();
  return (fingerprint) => {
    const count = (sent.get(fingerprint) ?? 0) + 1;
    sent.set(fingerprint, count);
    return count <= max;
  };
}

// Up to `max` events a day on one server instance: the free plan's per-key
// rate limits are not offered, so the app caps itself
// (docs/DECISIONS.md, 073).
export function createDailyErrorReportCap(
  max: number,
  today: () => string = () => new Date().toISOString().slice(0, 10),
): () => boolean {
  let day = "";
  let sent = 0;
  return () => {
    const now = today();
    if (now !== day) {
      day = now;
      sent = 0;
    }
    sent += 1;
    return sent <= max;
  };
}

// The browser integrations that are about errors, by name. The SDK's
// defaults hold others: `Breadcrumbs` and `Console` (URLs and console
// output), `BrowserSession` (a session envelope sent on every page load,
// with no error, that `beforeSend` never sees), `BrowserTracing`,
// `HttpContext`, `CultureContext`, `ConversationId`. A name not in this
// union is a non-error integration, and the type refuses it.
type ErrorClientIntegrationName =
  | "GlobalHandlers"
  | "LinkedErrors"
  | "Dedupe"
  | "BrowserApiErrors"
  | "EventFilters"
  | "FunctionToString"
  // Rewrites stack frame file names; it collects nothing.
  | "NextjsClientStackFrameNormalization";

const errorClientIntegrationNames = [
  "GlobalHandlers",
  "LinkedErrors",
  "Dedupe",
  "BrowserApiErrors",
  "EventFilters",
  "FunctionToString",
  "NextjsClientStackFrameNormalization",
] as const satisfies readonly ErrorClientIntegrationName[];

export function isErrorClientIntegration(name: string): boolean {
  return (errorClientIntegrationNames as readonly string[]).includes(name);
}

// A server render error reaches the browser's error boundary with a digest and
// without its message: `onRequestError` has already reported it, with the
// route. The boundary stays silent, so one error makes one report.
export function isServerReportedBoundaryError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { digest?: unknown }).digest === "string"
  );
}
