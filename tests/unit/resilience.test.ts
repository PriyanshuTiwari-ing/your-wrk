import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  backoffMs,
  CircuitBreaker,
  CircuitOpenError,
  retry,
  type BreakerState,
} from "@/server/resilience";

const boom = new Error("provider down");

describe("retry", () => {
  it("stops at `attempts` and rethrows the last error", async () => {
    const fn = vi.fn((): Promise<never> => Promise.reject(boom));
    await expect(
      retry(fn, { attempts: 4, retryOn: () => true, idempotent: true, sleep: () => Promise.resolve() }),
    ).rejects.toBe(boom);
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it("does not retry when retryOn says no", async () => {
    const fn = vi.fn((): Promise<never> => Promise.reject(boom));
    await expect(
      retry(fn, { attempts: 5, retryOn: () => false, idempotent: true, sleep: () => Promise.resolve() }),
    ).rejects.toBe(boom);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("returns the first success and passes the same idempotency key on every attempt", async () => {
    const keys: (string | undefined)[] = [];
    const result = await retry(
      ({ attempt, idempotencyKey }) => {
        keys.push(idempotencyKey);
        return attempt < 3 ? Promise.reject(boom) : Promise.resolve("ok");
      },
      { retryOn: () => true, idempotencyKey: "key-123", sleep: () => Promise.resolve() },
    );
    expect(result).toBe("ok");
    expect(keys).toEqual(["key-123", "key-123", "key-123"]);
  });

  it("rejects an empty idempotency key", async () => {
    await expect(retry(() => Promise.resolve(1), { retryOn: () => true, idempotencyKey: "" })).rejects.toThrow(TypeError);
  });

  it("never retries a CircuitOpenError", async () => {
    const fn = vi.fn((): Promise<never> => Promise.reject(new CircuitOpenError("resend", 1000)));
    await expect(retry(fn, { retryOn: () => true, idempotent: true, sleep: () => Promise.resolve() })).rejects.toBeInstanceOf(
      CircuitOpenError,
    );
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("stops retrying when the signal is aborted", async () => {
    const controller = new AbortController();
    const fn = vi.fn((): Promise<never> => {
      controller.abort();
      return Promise.reject(boom);
    });
    await expect(retry(fn, { retryOn: () => true, idempotent: true, signal: controller.signal })).rejects.toBe(boom);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits a jittered delay in [0, maxMs] between attempts", async () => {
    const delays: number[] = [];
    const randoms = [0, 0.5, 0.999999, 0.25, 0.75, 0.1];
    let i = 0;
    await expect(
      retry(() => Promise.reject(boom), {
        attempts: 7,
        baseMs: 100,
        maxMs: 800,
        retryOn: () => true,
        idempotent: true,
        random: () => randoms[i++ % randoms.length] ?? 0,
        sleep: (ms) => {
          delays.push(ms);
          return Promise.resolve();
        },
      }),
    ).rejects.toBe(boom);
    expect(delays).toHaveLength(6);
    for (const d of delays) {
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(800);
    }
  });
});

describe("backoffMs", () => {
  it("is full jitter: 0 at random()=0 and strictly below the capped ceiling at the top", () => {
    expect(backoffMs(1, 200, 2000, () => 0)).toBe(0);
    expect(backoffMs(1, 200, 2000, () => 0.999999)).toBeLessThan(200);
    expect(backoffMs(3, 200, 2000, () => 0.999999)).toBeLessThan(800);
  });

  it("never exceeds maxMs, however many attempts", () => {
    for (let attempt = 1; attempt <= 40; attempt++) {
      for (const r of [0, 0.3, 0.7, 0.999999]) {
        const ms = backoffMs(attempt, 200, 2000, () => r);
        expect(ms).toBeGreaterThanOrEqual(0);
        expect(ms).toBeLessThanOrEqual(2000);
      }
    }
  });

  it("stays in range with the real Math.random", () => {
    for (let n = 0; n < 500; n++) {
      const ms = backoffMs(6, 200, 2000);
      expect(ms).toBeGreaterThanOrEqual(0);
      expect(ms).toBeLessThanOrEqual(2000);
    }
  });
});

describe("CircuitBreaker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const fail = () => Promise.reject(boom);
  const succeed = () => Promise.resolve("ok");

  function make() {
    const transitions: string[] = [];
    // Built after useFakeTimers so its default clock is the faked Date.now.
    const breaker = new CircuitBreaker("resend", {
      onTransition: (_p: string, from: BreakerState, to: BreakerState) => transitions.push(`${from}>${to}`),
    });
    return { breaker, transitions };
  }

  async function trip(breaker: CircuitBreaker, times = 5) {
    for (let n = 0; n < times; n++) await expect(breaker.execute(fail)).rejects.toBe(boom);
  }

  it("stays closed below 5 consecutive failures, and a success resets the count", async () => {
    const { breaker } = make();
    await trip(breaker, 4);
    expect(breaker.state).toBe("closed");
    await breaker.execute(succeed);
    await trip(breaker, 4);
    expect(breaker.state).toBe("closed");
  });

  it("opens after 5 failures and then fails fast without calling the provider", async () => {
    const { breaker, transitions } = make();
    await trip(breaker);
    expect(breaker.state).toBe("open");
    const fn = vi.fn(succeed);
    await expect(breaker.execute(fn)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(fn).not.toHaveBeenCalled();
    expect(transitions).toEqual(["closed>open"]);
  });

  it("stays open until 30 s have passed, then lets one trial through (half-open)", async () => {
    const { breaker } = make();
    await trip(breaker);
    vi.advanceTimersByTime(29_999);
    await expect(breaker.execute(succeed)).rejects.toBeInstanceOf(CircuitOpenError);
    vi.advanceTimersByTime(1);

    let release!: () => void;
    const trial = breaker.execute(() => new Promise<string>((resolve) => {
        release = () => { resolve("ok"); };
      }));
    expect(breaker.state).toBe("half-open");
    // Only one trial at a time.
    await expect(breaker.execute(succeed)).rejects.toBeInstanceOf(CircuitOpenError);
    release();
    await expect(trial).resolves.toBe("ok");
  });

  it("closes on a successful trial", async () => {
    const { breaker, transitions } = make();
    await trip(breaker);
    vi.advanceTimersByTime(30_000);
    await expect(breaker.execute(succeed)).resolves.toBe("ok");
    expect(breaker.state).toBe("closed");
    expect(transitions).toEqual(["closed>open", "open>half-open", "half-open>closed"]);
    // and counting starts afresh
    await trip(breaker, 4);
    expect(breaker.state).toBe("closed");
  });

  it("re-opens on a failed trial and waits another 30 s", async () => {
    const { breaker, transitions } = make();
    await trip(breaker);
    vi.advanceTimersByTime(30_000);
    await expect(breaker.execute(fail)).rejects.toBe(boom);
    expect(breaker.state).toBe("open");
    vi.advanceTimersByTime(29_000);
    await expect(breaker.execute(succeed)).rejects.toBeInstanceOf(CircuitOpenError);
    vi.advanceTimersByTime(1000);
    await expect(breaker.execute(succeed)).resolves.toBe("ok");
    expect(transitions).toEqual(["closed>open", "open>half-open", "half-open>open", "open>half-open", "half-open>closed"]);
  });

  it("does not count errors that isFailure rejects (e.g. our own bad input)", async () => {
    const breaker = new CircuitBreaker("resend", { isFailure: (e) => e !== boom });
    for (let n = 0; n < 10; n++) await expect(breaker.execute(fail)).rejects.toBe(boom);
    expect(breaker.state).toBe("closed");
  });
});
