import "server-only";
import { env } from "@/env";
import { child, logger } from "@/lib/log/logger";
import { isRequestId } from "@/lib/log/request-id";

/**
 * Provider-neutral error reporting. Every server error is reported once, here:
 * one structured `logger.error` line with safe context, then (only when
 * SENTRY_DSN is set AND @sentry/nextjs is installed) a forward to Sentry.
 * Nothing is added to package.json for it: installing the package and setting
 * the DSN is the whole integration.
 *
 * Safe context only: digest, path without its query string, method, route type
 * and request id. Never bodies, cookies, headers or the error message (a message
 * can carry user input). The log keeps the error name and the stack frames; the
 * stack's first lines hold the message, so they are dropped.
 *
 * Callers: `onRequestError` in instrumentation.ts for errors that escape a
 * handler, and route catch blocks that turn an unknown error into
 * AppError("INTERNAL") via `reportRequestError`. A caught-and-converted error
 * never reaches `onRequestError`, so each error is reported once.
 */

export type ErrorContext = {
  digest?: string | undefined;
  path?: string | undefined;
  method?: string | undefined;
  routeType?: string | undefined;
  requestId?: string | undefined;
};

type SentryLike = {
  init(options: Record<string, unknown>): unknown;
  captureException(error: unknown, hint?: { tags?: Record<string, string> }): unknown;
};

const MAX_FRAMES = 25;

/** Stack frames only ("    at ..."): the leading `Name: message` lines are dropped on purpose. */
function framesOf(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined;
  const frames = error.stack.split("\n").filter((line) => /^\s+at /.test(line));
  return frames.length ? frames.slice(0, MAX_FRAMES).join("\n") : undefined;
}

/** Short printable tokens only: a context value must never be able to carry content or split a line. */
function token(value: string | undefined, pattern: RegExp): string | undefined {
  return value !== undefined && pattern.test(value) ? value : undefined;
}

/** Pathname only: no query string (it can hold personal data), no control characters, capped. */
function safePath(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const pathname = path.split(/[?#]/, 1)[0] ?? "";
  return /^[\x21-\x7e]{1,200}$/.test(pathname) ? pathname : undefined;
}

let sentry: Promise<SentryLike | null> | undefined;

function loadSentry(): Promise<SentryLike | null> {
  const dsn = env.SENTRY_DSN;
  if (!dsn) return Promise.resolve(null);

  sentry ??= (async () => {
    try {
      // A variable specifier, so the bundler neither resolves nor requires the package.
      const name = "@sentry/nextjs";
      // eslint-disable-next-line no-unsanitized/method -- the specifier is the constant above, never input
      const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ name)) as SentryLike;
      mod.init({ dsn, sendDefaultPii: false, tracesSampleRate: 0 });
      return mod;
    } catch {
      logger.warn({ component: "report" }, "SENTRY_DSN is set but @sentry/nextjs could not be loaded; logging only");
      return null;
    }
  })();
  return sentry;
}

/** Never throws: reporting an error must not become a second error. */
export async function reportError(error: unknown, context: ErrorContext = {}): Promise<void> {
  const rawDigest = context.digest ?? (error as { digest?: unknown } | null)?.digest;
  const safe = {
    digest: typeof rawDigest === "string" ? token(rawDigest, /^[\w-]{1,64}$/) : undefined,
    path: safePath(context.path),
    method: token(context.method, /^[A-Z]{3,10}$/),
    routeType: token(context.routeType, /^[a-z-]{1,20}$/),
    requestId: isRequestId(context.requestId) ? context.requestId : undefined,
  };

  try {
    child(safe.requestId).error(
      {
        event: "server_error",
        errorName: error instanceof Error ? error.name : typeof error,
        digest: safe.digest,
        path: safe.path,
        method: safe.method,
        routeType: safe.routeType,
        stack: framesOf(error),
      },
      "server error",
    );
  } catch {
    // Logging itself failed (stdout closed?). Nothing further to do.
  }

  try {
    const client = await loadSentry();
    if (!client) return;
    const tags: Record<string, string> = {};
    for (const [key, value] of Object.entries(safe)) if (value !== undefined) tags[key] = value;
    client.captureException(error, { tags });
  } catch {
    // The vendor failing must not matter to the request.
  }
}

/** For a route catch block: reports an unknown error with the request's own safe context. */
export function reportRequestError(error: unknown, request: Request, routeType = "route"): Promise<void> {
  return reportError(error, {
    path: new URL(request.url).pathname,
    method: request.method,
    routeType,
    requestId: request.headers.get("x-request-id") ?? undefined,
  });
}
