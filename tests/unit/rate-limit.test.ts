import { beforeEach, describe, expect, it, vi } from "vitest";

// The Upstash client and Ratelimit class are replaced; the limiter-selection and fail-open logic is the real code.
// How the real sliding-window / token-bucket behave against Redis is covered by the integration project.
const state = vi.hoisted(
  (): { redis: object | null; outcome: Record<string, unknown> | Error; constructed: string[]; warn: ReturnType<typeof vi.fn> } => ({
    redis: {},
    outcome: { success: true, limit: 5, remaining: 4, reset: 123 },
    constructed: [],
    warn: vi.fn(),
  }),
);

vi.mock("@/server/db/redis", () => ({ getRedis: () => state.redis }));
vi.mock("@/server/log/logger", () => ({ logger: { warn: state.warn } }));
vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    static slidingWindow = () => ({});
    static tokenBucket = () => ({});
    constructor(options: { prefix: string }) {
      state.constructed.push(options.prefix);
    }
    limit() {
      return state.outcome instanceof Error ? Promise.reject(state.outcome) : Promise.resolve(state.outcome);
    }
  }
  return { Ratelimit };
});

async function load() {
  vi.resetModules();
  return import("@/server/security/rate-limit");
}

beforeEach(() => {
  state.redis = {};
  state.outcome = { success: true, limit: 5, remaining: 4, reset: 123 };
  state.constructed = [];
  state.warn.mockReset();
});

describe("limiterFor", () => {
  it.each([
    ["/api/contact", "contact"],
    ["/api/inquiries", "contact"],
    ["/api/inquiries/", "contact"],
    ["/api/inquiries/123", "contact"],
    ["/api/rum", "beacon"],
    ["/api/collect", "beacon"],
    ["/api/csp-report", "beacon"],
    ["/api/anything-else", "api"],
    ["/api/contacts", "api"],
    ["/", "api"],
  ])("%s → %s", async (path, name) => {
    const { limiterFor } = await load();
    expect(limiterFor(path)).toBe(name);
  });
});

describe("limit", () => {
  it("returns the limiter's decision as enforced", async () => {
    const { limit } = await load();
    expect(await limit("contact", "k")).toEqual({ success: true, limit: 5, remaining: 4, reset: 123, enforced: true });
    expect(state.constructed.sort()).toEqual(["rl:api", "rl:beacon", "rl:contact"]);
  });

  it("passes a denial through", async () => {
    state.outcome = { success: false, limit: 5, remaining: 0, reset: 999 };
    const { limit } = await load();
    expect(await limit("contact", "k")).toMatchObject({ success: false, remaining: 0, enforced: true });
  });

  it("fails open, not enforced, when Redis is not configured", async () => {
    state.redis = null;
    const { limit } = await load();
    expect(await limit("api", "k")).toEqual({ success: true, limit: 0, remaining: 0, reset: 0, enforced: false });
    await limit("api", "k");
    expect(state.warn).toHaveBeenCalledTimes(1);
  });

  it("fails open on a Redis timeout", async () => {
    state.outcome = { success: true, limit: 0, remaining: 0, reset: 0, reason: "timeout" };
    const { limit } = await load();
    expect(await limit("api", "k")).toMatchObject({ success: true, enforced: false });
  });

  it("fails open and never throws when Redis errors", async () => {
    state.outcome = new Error("ECONNRESET");
    const { limit } = await load();
    await expect(limit("beacon", "k")).resolves.toMatchObject({ success: true, enforced: false });
  });
});
