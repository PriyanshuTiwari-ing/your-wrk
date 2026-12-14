import "server-only";
/**
 * Timeouts, jittered retries and a circuit breaker for calls to outside
 * providers, so a slow or failing one never hangs a request or repeats a side
 * effect. Pure: no I/O, no env, no logging (inject `onTransition` to observe the
 * breaker), so it can be unit-tested without the server runtime.
 *
 * The breaker is in-memory and per process: on serverless each instance trips on
 * its own. That is a deliberate floor, not a fleet-wide guarantee.
 */

/* ------------------------------------------------------------------ */
/* Timeout                                                            */
/* ------------------------------------------------------------------ */

export class TimeoutError extends Error {
  constructor(readonly ms: number) {
    super(`timed out after ${String(ms)} ms`);
    this.name = "TimeoutError";
  }
}

export class CircuitOpenError extends Error {
  constructor(
    readonly provider: string,
    /** Milliseconds until the breaker lets a trial through. */
    readonly retryAfterMs: number,
  ) {
    super(`circuit open for ${provider}`);
    this.name = "CircuitOpenError";
  }
}

/** An abort reason is an Error in practice (DOMException); wrap anything else so rejections always are. */
const asError = (reason: unknown): Error => (reason instanceof Error ? reason : new Error("aborted", { cause: reason }));

/**
 * Bounds `work` to `ms` using `AbortSignal.timeout`.
 *  - A function receives the signal, so a `fetch` can really be cancelled.
 *  - A bare promise cannot be cancelled: the caller stops waiting, the work runs on.
 * `parent` (the request's own signal) aborts it early with the parent's reason.
 * Rejects with `TimeoutError` on expiry.
 */
export function withTimeout<T>(
  work: Promise<T> | ((signal: AbortSignal) => Promise<T>),
  ms: number,
  parent?: AbortSignal,
): Promise<T> {
  const timeout = AbortSignal.timeout(ms);
  const signal = parent ? AbortSignal.any([timeout, parent]) : timeout;

  return new Promise<T>((resolve, reject) => {
    // AbortSignal.timeout's own timer is unref'd, so on its own it would not keep the process alive:
    // a hung promise with nothing else pending would let a script exit silently instead of timing out.
    const keepAlive = setTimeout(() => undefined, ms);
    const onAbort = () => {
      clearTimeout(keepAlive);
      reject(timeout.aborted ? new TimeoutError(ms) : asError(signal.reason));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });

    const settle = <A extends unknown[]>(finish: (...args: A) => void) => {
      return (...args: A) => {
        clearTimeout(keepAlive);
        signal.removeEventListener("abort", onAbort);
        finish(...args);
      };
    };

    try {
      const promise = typeof work === "function" ? work(signal) : work;
      promise.then(settle(resolve), settle(reject));
    } catch (error) {
      settle(reject)(error);
    }
  });
}

/* ------------------------------------------------------------------ */
/* Retry                                                              */
/* ------------------------------------------------------------------ */

/** HTTP statuses worth another try: the request may succeed later. 4xx other than these never will. */
export const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([408, 425, 429, 500, 502, 503, 504]);

export const isRetryableStatus = (status: number) => RETRYABLE_STATUSES.has(status);

/**
 * Full jitter: a uniform random delay in [0, min(maxMs, baseMs * 2^(attempt-1))].
 * `attempt` is the one that just failed, counted from 1.
 */
export function backoffMs(attempt: number, baseMs: number, maxMs: number, random: () => number = Math.random): number {
  const ceiling = Math.min(maxMs, baseMs * 2 ** (attempt - 1));
  return Math.floor(random() * ceiling);
}

/**
 * A retry must say why it is safe. The type makes that unskippable: either the
 * operation is idempotent by nature (a read) or it carries an idempotency key
 * that is the same on every attempt.
 */
export type RetrySafety = { idempotent: true } | { idempotencyKey: string };

export type RetryOptions = {
  /** Total tries, first included. Default 3. */
  attempts?: number;
  baseMs?: number;
  maxMs?: number;
  /** Decides, per failure, whether another try is worth it. Required: there is no blind default. */
  retryOn: (error: unknown, attempt: number) => boolean;
  /** Stops waiting and retrying when the request is cancelled. */
  signal?: AbortSignal;
  /** Test seams. */
  random?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
} & RetrySafety;

export type AttemptContext = {
  /** 1-based. */
  attempt: number;
  /** The same value on every attempt; undefined for naturally idempotent calls. */
  idempotencyKey: string | undefined;
};

const sleepFor = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(asError(signal.reason));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(asError(signal?.reason));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/** Runs `fn` up to `attempts` times with full-jitter backoff. Rethrows the last error. */
export async function retry<T>(fn: (context: AttemptContext) => Promise<T>, options: RetryOptions): Promise<T> {
  const { attempts = 3, baseMs = 200, maxMs = 2000, retryOn, signal, random = Math.random, sleep = sleepFor } = options;
  const idempotencyKey = "idempotencyKey" in options ? options.idempotencyKey : undefined;
  if ("idempotencyKey" in options && !options.idempotencyKey) {
    throw new TypeError("retry: idempotencyKey must not be empty");
  }

  for (let attempt = 1; ; attempt++) {
    try {
      return await fn({ attempt, idempotencyKey });
    } catch (error) {
      if (attempt >= attempts || signal?.aborted || error instanceof CircuitOpenError || !retryOn(error, attempt)) {
        throw error;
      }
      await sleep(backoffMs(attempt, baseMs, maxMs, random), signal);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Circuit breaker                                                    */
/* ------------------------------------------------------------------ */

export type BreakerState = "closed" | "open" | "half-open";

export type BreakerOptions = {
  /** Consecutive failures that open it. Default 5. */
  failureThreshold?: number;
  /** How long it stays open before one trial. Default 30 000. */
  openMs?: number;
  /** Which errors count as the provider failing. Default: all. A 4xx caused by our own bad input should not trip it. */
  isFailure?: (error: unknown) => boolean;
  onTransition?: (provider: string, from: BreakerState, to: BreakerState) => void;
  /** Test seam. */
  now?: () => number;
};

/**
 * closed: calls pass; consecutive failures are counted, any success resets the count.
 * open: calls fail at once with CircuitOpenError until `openMs` has passed.
 * half-open: exactly one trial call is let through; success closes, failure re-opens.
 */
export class CircuitBreaker {
  private current: BreakerState = "closed";
  private failures = 0;
  private openedAt = 0;
  private trialInFlight = false;
  private readonly threshold: number;
  private readonly openMs: number;
  private readonly isFailure: (error: unknown) => boolean;
  private readonly now: () => number;

  constructor(
    readonly provider: string,
    private readonly options: BreakerOptions = {},
  ) {
    this.threshold = options.failureThreshold ?? 5;
    this.openMs = options.openMs ?? 30_000;
    this.isFailure = options.isFailure ?? (() => true);
    this.now = options.now ?? Date.now;
  }

  get state(): BreakerState {
    return this.current;
  }

  private moveTo(next: BreakerState) {
    const from = this.current;
    if (from === next) return;
    this.current = next;
    this.options.onTransition?.(this.provider, from, next);
  }

  private open() {
    this.openedAt = this.now();
    this.trialInFlight = false;
    this.moveTo("open");
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.current === "open") {
      const remaining = this.openedAt + this.openMs - this.now();
      if (remaining > 0) throw new CircuitOpenError(this.provider, remaining);
      this.moveTo("half-open");
    }

    if (this.current === "half-open") {
      if (this.trialInFlight) throw new CircuitOpenError(this.provider, this.openMs);
      this.trialInFlight = true;
    }
    const isTrial = this.current === "half-open";

    try {
      const result = await fn();
      this.failures = 0;
      if (isTrial) {
        this.trialInFlight = false;
        this.moveTo("closed");
      }
      return result;
    } catch (error) {
      if (!this.isFailure(error)) {
        // Not the provider's fault. A trial that ends this way proves nothing: let another through.
        if (isTrial) this.trialInFlight = false;
        throw error;
      }
      if (isTrial) this.open();
      else if (++this.failures >= this.threshold) this.open();
      throw error;
    }
  }
}

const breakers = new Map<string, CircuitBreaker>();

/** One breaker per provider name, created on first use. */
export function breakerFor(provider: string, options?: BreakerOptions): CircuitBreaker {
  let breaker = breakers.get(provider);
  if (!breaker) {
    breaker = new CircuitBreaker(provider, options);
    breakers.set(provider, breaker);
  }
  return breaker;
}

/* ------------------------------------------------------------------ */
/* Provider policies                                                  */
/* ------------------------------------------------------------------ */

/**
 *  turnstile  3.5 s, no retry: the visitor can resubmit, and a token is single-use anyway.
 *  resend     3.5 s, up to 2 retries, ONLY with an idempotency key, the same on every attempt.
 *  r2         5 s, up to 2 retries, for HEAD/GET only (idempotent by nature). Never PUT/DELETE.
 */
export const POLICIES = {
  turnstile: { timeoutMs: 3500, retries: 0 },
  resend: { timeoutMs: 3500, retries: 2 },
  r2: { timeoutMs: 5000, retries: 2 },
} as const;

export type ProviderName = keyof typeof POLICIES;

type CallOptions<P extends ProviderName> = {
  /** Which failures are worth a retry; the default retries timeouts and errors with a retryable `status`. */
  retryOn?: (error: unknown) => boolean;
  signal?: AbortSignal;
  breaker?: BreakerOptions;
} & (P extends "resend" ? { idempotencyKey: string } : unknown);

/** Timeouts and retryable HTTP statuses, whether thrown as `{ status }` or `{ statusCode }`. */
export const defaultRetryOn = (error: unknown): boolean => {
  if (error instanceof TimeoutError) return true;
  const { status, statusCode } = (error ?? {}) as { status?: unknown; statusCode?: unknown };
  const code = typeof status === "number" ? status : typeof statusCode === "number" ? statusCode : undefined;
  return code !== undefined && isRetryableStatus(code);
};

/**
 * One logical call to a provider: breaker around (retries around (timeout around the attempt)).
 * A call that fails after its retries counts as ONE failure for the breaker.
 * Each attempt gets its own timeout, its attempt number and the shared idempotency key.
 */
export function callProvider<P extends ProviderName, T>(
  provider: P,
  fn: (context: AttemptContext & { signal: AbortSignal }) => Promise<T>,
  options: CallOptions<P>,
): Promise<T> {
  const policy = POLICIES[provider];
  const key = (options as { idempotencyKey?: string }).idempotencyKey;
  const { signal, retryOn = defaultRetryOn } = options;

  const attemptOnce = (context: AttemptContext) =>
    withTimeout((attemptSignal) => fn({ ...context, signal: attemptSignal }), policy.timeoutMs, signal);

  const run = () =>
    policy.retries === 0
      ? attemptOnce({ attempt: 1, idempotencyKey: key })
      : retry(attemptOnce, {
          attempts: policy.retries + 1,
          retryOn,
          ...(signal ? { signal } : {}),
          ...(provider === "resend" ? { idempotencyKey: key ?? "" } : { idempotent: true as const }),
        });

  return breakerFor(provider, options.breaker).execute(run);
}
