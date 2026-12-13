import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { dummyEnv } from "@/scripts/dummy-env.mjs";
import { AppError } from "@/server/errors";

/** Its own file, so its own process: getEnv() memoizes, and this one needs NODE_ENV=development. */
Object.assign(process.env, dummyEnv, {
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
  APP_URL: "https://savriol.com",
  NODE_ENV: "development",
});

afterEach(() => { mock.restoreAll(); });
const reply = (json: unknown) =>
  mock.method(globalThis, "fetch", () => Promise.resolve(new Response(JSON.stringify(json))));

describe("verifyTurnstile outside production", () => {
  it("accepts localhost and the hostname of Cloudflare's test response", async () => {
    const { verifyTurnstile } = await import("@/server/security/turnstile");
    reply({ success: true, hostname: "localhost" });
    await verifyTurnstile({ token: "XXXX.DUMMY.TOKEN.XXXX", expectedAction: "inquiry" });
    mock.restoreAll();
    reply({ success: true, hostname: "example.com" });
    await verifyTurnstile({ token: "XXXX.DUMMY.TOKEN.XXXX", expectedAction: "inquiry" });
  });

  it("still enforces success and the action", async () => {
    const { verifyTurnstile } = await import("@/server/security/turnstile");
    reply({ success: false, "error-codes": ["invalid-input-secret"] });
    await assert.rejects(
      verifyTurnstile({ token: "XXXX.DUMMY.TOKEN.XXXX", expectedAction: "inquiry" }),
      (e) => e instanceof AppError && e.code === "SPAM",
    );
    mock.restoreAll();
    reply({ success: true, hostname: "localhost", action: "login" });
    await assert.rejects(
      verifyTurnstile({ token: "XXXX.DUMMY.TOKEN.XXXX", expectedAction: "inquiry" }),
      (e) => e instanceof AppError && e.code === "SPAM",
    );
  });
});
