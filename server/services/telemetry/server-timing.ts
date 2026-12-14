import "server-only";
/**
 * Builds a Server-Timing response header from measured steps.
 * Only for dynamic route handlers: static pages have no per-request work to time.
 * Metric names are fixed literals chosen by the caller; never pass user input.
 */
export class ServerTiming {
  private readonly entries: string[] = [];

  /** Runs `fn`, records how long it took (also when it throws), and returns its result. */
  async measure<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
    const start = performance.now();
    try {
      return await fn();
    } finally {
      this.entries.push(`${token(name)};dur=${(performance.now() - start).toFixed(1)}`);
    }
  }

  /** The header value, e.g. `parse;dur=0.4, redis;dur=12.3`. Empty when nothing was measured. */
  header(): string {
    return this.entries.join(", ");
  }

  /** Adds the header to `headers` when something was measured. */
  applyTo(headers: Headers): void {
    const value = this.header();
    if (value) headers.set("Server-Timing", value);
  }
}

/** Server-Timing metric names are HTTP tokens; anything else becomes "_". */
function token(name: string): string {
  return name.replace(/[^\w-]/g, "_") || "_";
}
