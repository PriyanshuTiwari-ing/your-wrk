import { describe, expect, it } from "vitest";
import { canonicalSha256 } from "@/server/services/idempotency";

describe("canonicalSha256", () => {
  const body = { name: "Ada", budget: "5k_15k", nested: { a: 1, b: [1, 2, { x: true, y: null }] } };

  it("returns 64 lower-case hex characters", async () => {
    expect(await canonicalSha256(body)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is not affected by key order, at any depth", async () => {
    const reordered = { nested: { b: [1, 2, { y: null, x: true }], a: 1 }, budget: "5k_15k", name: "Ada" };
    expect(await canonicalSha256(reordered)).toBe(await canonicalSha256(body));
  });

  it("changes when any value changes", async () => {
    const base = await canonicalSha256(body);
    const variants: unknown[] = [
      { ...body, name: "Ade" },
      { ...body, budget: "15k_50k" },
      { ...body, nested: { ...body.nested, a: 2 } },
      { ...body, nested: { a: 1, b: [1, 2, { x: false, y: null }] } },
      { ...body, extra: 1 },
    ];
    for (const variant of variants) expect(await canonicalSha256(variant)).not.toBe(base);
  });

  it("is sensitive to array order and to type (1 vs '1')", async () => {
    expect(await canonicalSha256({ a: [1, 2] })).not.toBe(await canonicalSha256({ a: [2, 1] }));
    expect(await canonicalSha256({ a: 1 })).not.toBe(await canonicalSha256({ a: "1" }));
  });

  it("drops undefined members, as JSON does", async () => {
    expect(await canonicalSha256({ a: 1, b: undefined })).toBe(await canonicalSha256({ a: 1 }));
  });

  it("refuses values that have no canonical form", async () => {
    await expect(canonicalSha256({ a: BigInt(1) })).rejects.toThrow(TypeError);
    await expect(canonicalSha256({ a: Number.NaN })).rejects.toThrow(TypeError);
  });
});
