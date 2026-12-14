import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { AppError, ERROR_STATUS, toPublicError, type ErrorCode } from "@/server/errors";
import { jsonError, type ActionResult } from "@/server/result";
import { z } from "@/shared/zod";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  SPAM: 422,
  IDEMPOTENCY_MISMATCH: 409,
  UPSTREAM: 502,
  INTERNAL: 500,
};
const CODES = Object.keys(STATUS) as ErrorCode[];

describe("AppError", () => {
  it("maps every code to its HTTP status, also on the class", () => {
    assert.deepEqual({ ...ERROR_STATUS }, STATUS);
    assert.deepEqual({ ...AppError.statusByCode }, STATUS);
    for (const code of CODES) assert.equal(new AppError(code).status, STATUS[code]);
  });

  it("is an Error with a safe default public message per code", () => {
    for (const code of CODES) {
      const error = new AppError(code);
      assert.ok(error instanceof Error && error instanceof AppError);
      assert.equal(error.code, code);
      assert.ok(error.publicMessage.length > 0);
      assert.equal(error.name, "AppError");
    }
  });

  it("keeps a custom public message, details and the cause", () => {
    const cause = new Error("connect ECONNREFUSED 10.0.0.5:5432");
    const error = new AppError("VALIDATION", { publicMessage: "Check your email.", details: { email: "Invalid." }, cause });
    assert.equal(error.publicMessage, "Check your email.");
    assert.deepEqual(error.details, { email: "Invalid." });
    assert.equal(error.cause, cause);
  });

  it("has no details unless some were given, and toPublicError then omits the key", () => {
    const error = new AppError("NOT_FOUND");
    assert.equal(error.details, undefined);
    assert.ok(!("details" in toPublicError(error)));
  });
});

describe("toPublicError", () => {
  it("exposes only the public fields of an AppError", () => {
    const error = new AppError("CONFLICT", { publicMessage: "Already exists.", cause: new Error("duplicate key value violates unique constraint") });
    assert.deepEqual(toPublicError(error), { code: "CONFLICT", message: "Already exists." });
  });

  it("includes field details when present", () => {
    const error = new AppError("VALIDATION", { details: { name: "Required." } });
    assert.deepEqual(toPublicError(error), { code: "VALIDATION", message: error.publicMessage, details: { name: "Required." } });
  });

  const leaky: Array<[string, unknown]> = [
    ["the spec's example", new Error("db password=x")],
    ["a SQL error", new Error('select * from "users" where email = $1 failed: relation "users" does not exist')],
    ["a connection error", Object.assign(new Error("connect ECONNREFUSED ep-cool-123.us-east-2.aws.neon.tech:5432"), { code: "ECONNREFUSED" })],
    ["an error with a stack", (() => { const e = new Error("boom"); e.stack = "Error: boom\n    at /srv/app/secret-path.ts:1:1"; return e; })()],
    ["a TypeError", new TypeError("Cannot read properties of undefined (reading 'token')")],
    ["a thrown string", "postgres://user:hunter2@host/db"],
    ["a thrown object", { password: "hunter2", message: "nope" }],
    ["null", null],
    ["undefined", undefined],
    ["a number", 42],
  ];
  for (const [label, thrown] of leaky) {
    it(`turns ${label} into a generic INTERNAL error`, () => {
      assert.deepEqual(toPublicError(thrown), { code: "INTERNAL", message: "Something went wrong." });
    });
  }

  it("never serialises the cause of an AppError", () => {
    const error = new AppError("UPSTREAM", { cause: new Error("api key sk_live_SECRET rejected") });
    assert.ok(!JSON.stringify(toPublicError(error)).includes("SECRET"));
  });
});

describe("jsonError", () => {
  for (const code of CODES) {
    it(`answers ${code} with status ${String(STATUS[code])} and the public body`, async () => {
      const error = new AppError(code, { publicMessage: "Safe text." });
      const response = jsonError(error);
      assert.equal(response.status, STATUS[code]);
      assert.deepEqual(await response.json(), { code, message: "Safe text." });
    });
  }

  it("sets no-store, nosniff and a JSON content type", () => {
    const response = jsonError(new AppError("NOT_FOUND"));
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
    assert.match(response.headers.get("Content-Type") ?? "", /^application\/json/);
  });

  it("answers 500 with the generic body for anything that is not an AppError", async () => {
    const response = jsonError(new Error("db password=x"));
    assert.equal(response.status, 500);
    const text = await response.text();
    assert.deepEqual(JSON.parse(text), { code: "INTERNAL", message: "Something went wrong." });
    assert.ok(!text.includes("password"));
  });

  it("adds headers from init, such as Retry-After", () => {
    const response = jsonError(new AppError("RATE_LIMITED"), { headers: { "Retry-After": "120" } });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("Retry-After"), "120");
  });

  it("does not let init override the fixed headers or the status", () => {
    const response = jsonError(new AppError("FORBIDDEN"), {
      status: 200,
      headers: { "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "" },
    });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  });

  it("matches the ActionResult failure shape", () => {
    const failed: ActionResult<number> = { ok: false, error: toPublicError(new AppError("VALIDATION", { details: { a: "b" } })) };
    const succeeded: ActionResult<number> = { ok: true, data: 1 };
    assert.equal(failed.ok, false);
    assert.equal(succeeded.ok, true);
  });
});

describe("shared/zod", () => {
  it("turns on jitless, so Zod never compiles validators with new Function", () => {
    assert.equal(z.core.globalConfig.jitless, true);

    const real = globalThis.Function;
    let calls = 0;
    globalThis.Function = new Proxy(real, {
      construct(target, args: unknown[]) { calls += 1; return Reflect.construct(target, args) as object; },
      apply(target, self: unknown, args: unknown[]) { calls += 1; return Reflect.apply(target, self, args) as unknown; },
    });
    try {
      const schema = z.strictObject({ name: z.string().max(5), tags: z.array(z.string().max(3)).max(2) });
      assert.equal(schema.safeParse({ name: "ok", tags: ["a"] }).success, true);
      assert.equal(schema.safeParse({ name: "too long", tags: [] }).success, false);
    } finally {
      globalThis.Function = real;
    }
    assert.equal(calls, 0);
  });
});

describe("folder architecture", () => {
  const root = (path: string) => new URL(`../../${path}`, import.meta.url);

  it("has every backend folder, with no src/ directory", () => {
    const folders = ["db", "services", "validators", "security", "email", "jobs", "log"].map((name) => `server/${name}`);
    for (const folder of [...folders, "shared/validators"]) assert.ok(existsSync(root(folder)), `${folder} is missing`);
    assert.ok(!existsSync(root("src")), "src/ must not exist");
  });

  it("keeps server-only out of the files client code may import", () => {
    for (const file of ["server/errors.ts", "server/result.ts", "shared/zod.ts"]) {
      assert.ok(!readFileSync(root(file), "utf8").includes('"server-only"'), `${file} must not import server-only`);
    }
  });
});
