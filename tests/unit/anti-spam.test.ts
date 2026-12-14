import { describe, expect, it } from "vitest";
import { AppError } from "@/server/errors";
import { assertHuman } from "@/server/security/anti-spam";

const NOW = 1_800_000_000_000;

function codeOf(fn: () => void) {
  try {
    fn();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return "PASS";
}

describe("assertHuman", () => {
  it("rejects a filled honeypot as SPAM, however old the form is", () => {
    expect(codeOf(() => { assertHuman({ website: "http://x", startedAt: NOW - 60_000 }, NOW); })).toBe("SPAM");
  });

  it("rejects a form submitted 1 s after it appeared as SPAM", () => {
    expect(codeOf(() => { assertHuman({ startedAt: NOW - 1000 }, NOW); })).toBe("SPAM");
  });

  it("passes a form submitted 5 s after it appeared", () => {
    expect(codeOf(() => { assertHuman({ startedAt: NOW - 5000 }, NOW); })).toBe("PASS");
  });

  it("treats exactly 3 s as human and 2.999 s as SPAM", () => {
    expect(codeOf(() => { assertHuman({ startedAt: NOW - 3000 }, NOW); })).toBe("PASS");
    expect(codeOf(() => { assertHuman({ startedAt: NOW - 2999 }, NOW); })).toBe("SPAM");
  });

  it("rejects a start more than 60 s in the future as VALIDATION, not SPAM", () => {
    expect(codeOf(() => { assertHuman({ startedAt: NOW + 61_000 }, NOW); })).toBe("VALIDATION");
  });

  it("tolerates up to 60 s of clock skew (then fails the timing check as SPAM)", () => {
    expect(codeOf(() => { assertHuman({ startedAt: NOW + 60_000 }, NOW); })).toBe("SPAM");
  });

  it("rejects a start older than 24 h as VALIDATION", () => {
    expect(codeOf(() => { assertHuman({ startedAt: NOW - 86_400_001 }, NOW); })).toBe("VALIDATION");
  });

  it("defaults `now` to the clock", () => {
    expect(codeOf(() => { assertHuman({ startedAt: Date.now() - 10_000 }); })).toBe("PASS");
  });
});
