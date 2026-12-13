import { MockAgent, getGlobalDispatcher, setGlobalDispatcher, type Dispatcher } from "undici";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/errors";
import { verifyTurnstile } from "@/server/security/turnstile";

// The network is mocked (undici MockAgent); verifyTurnstile's decision logic is the real code.
// Env comes from dummyEnv: APP_URL is http://localhost:3000, so the expected hostname is "localhost".

const ORIGIN = "https://challenges.cloudflare.com";
const PATH = "/turnstile/v0/siteverify";
const TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

let agent: MockAgent;
let original: Dispatcher;

beforeAll(() => {
  original = getGlobalDispatcher();
});
beforeEach(() => {
  agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await agent.close();
});
afterAll(() => {
  setGlobalDispatcher(original);
});

const reply = (status: number, body: unknown) =>
  agent.get(ORIGIN).intercept({ path: PATH, method: "POST" }).reply(status, body as object);

async function codeOf(promise: Promise<void>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return "PASS";
}

describe("verifyTurnstile", () => {
  // Env.NODE_ENV is "test" (not production) and the hostname must still match unless it is localhost.
  it("passes on success with the expected hostname and action", async () => {
    reply(200, { success: true, hostname: "localhost", action: "inquiry" });
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("PASS");
  });

  it("passes when Cloudflare reports no action", async () => {
    reply(200, { success: true, hostname: "localhost" });
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("PASS");
  });

  it("success + wrong hostname → SPAM", async () => {
    reply(200, { success: true, hostname: "evil.example", action: "inquiry" });
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("SPAM");
  });

  it("success + wrong action → SPAM", async () => {
    reply(200, { success: true, hostname: "localhost", action: "login" });
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("SPAM");
  });

  it("success: false with a bad-token code → SPAM", async () => {
    reply(200, { success: false, "error-codes": ["invalid-input-response"] });
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("SPAM");
  });

  it("success: false with Cloudflare's internal-error → UPSTREAM (retryable, not the visitor's fault)", async () => {
    reply(200, { success: false, "error-codes": ["internal-error"] });
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("UPSTREAM");
  });

  it("timeout → UPSTREAM", async () => {
    // The real AbortSignal.timeout path, only shortened so the suite stays fast.
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => realTimeout(25));
    agent.get(ORIGIN).intercept({ path: PATH, method: "POST" }).reply(200, { success: true, hostname: "localhost" }).delay(600);
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("UPSTREAM");
  });

  it("network error → UPSTREAM", async () => {
    agent.get(ORIGIN).intercept({ path: PATH, method: "POST" }).replyWithError(new Error("socket hang up to 1.2.3.4"));
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("UPSTREAM");
  });

  it("non-2xx → UPSTREAM", async () => {
    reply(503, "unavailable");
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("UPSTREAM");
  });

  it("malformed body → UPSTREAM (fails closed, never a pass)", async () => {
    reply(200, { nope: true });
    expect(await codeOf(verifyTurnstile({ token: TOKEN, expectedAction: "inquiry" }))).toBe("UPSTREAM");
  });

  it("empty or oversize token → SPAM without calling Cloudflare", async () => {
    expect(await codeOf(verifyTurnstile({ token: "", expectedAction: "inquiry" }))).toBe("SPAM");
    expect(await codeOf(verifyTurnstile({ token: "t".repeat(2049), expectedAction: "inquiry" }))).toBe("SPAM");
    agent.assertNoPendingInterceptors();
  });

  it("sends the secret, token, remoteip and idempotency_key, and never leaks them in the error", async () => {
    reply(200, { success: false, "error-codes": ["timeout-or-duplicate"] });
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const error: unknown = await verifyTurnstile({
      token: TOKEN,
      ip: "203.0.113.9",
      expectedAction: "inquiry",
      idempotencyKey: "idem-key-1234567890",
    }).catch((e: unknown) => e);

    const init = fetchSpy.mock.calls[0]?.[1];
    const params = new URLSearchParams(init?.body as URLSearchParams);
    expect(params.get("secret")).toBe("ci-dummy-turnstile");
    expect(params.get("response")).toBe(TOKEN);
    expect(params.get("remoteip")).toBe("203.0.113.9");
    expect(params.get("idempotency_key")).toBe("idem-key-1234567890");

    expect(error).toBeInstanceOf(AppError);
    const thrown = error as AppError;
    const exposed = JSON.stringify({ message: thrown.message, public: thrown.publicMessage });
    expect(exposed).not.toContain(TOKEN);
    expect(exposed).not.toContain("ci-dummy-turnstile");
  });
});
