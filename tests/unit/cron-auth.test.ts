import { describe, expect, it } from "vitest";
import { bearerMatches } from "@/server/security/cron-auth";

const SECRET = "s".repeat(40);

describe("bearerMatches", () => {
  it("accepts the exact secret as a Bearer token", () => {
    expect(bearerMatches(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });
  it.each([
    ["no header", null],
    ["empty header", ""],
    ["wrong scheme", `Basic ${SECRET}`],
    ["no scheme", SECRET],
    ["lower-case scheme", `bearer ${SECRET}`],
    ["wrong token", `Bearer ${"x".repeat(40)}`],
    ["prefix of the token", `Bearer ${SECRET.slice(0, 39)}`],
    ["token plus suffix", `Bearer ${SECRET}x`],
    ["empty token", "Bearer "],
  ])("rejects %s", (_name, header) => {
    expect(bearerMatches(header, SECRET)).toBe(false);
  });
});
