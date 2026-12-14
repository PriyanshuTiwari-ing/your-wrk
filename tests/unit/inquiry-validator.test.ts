import { describe, expect, it } from "vitest";
import { InquiryInput } from "@/shared/validators/inquiry";

const valid = {
  name: "Ada Lovelace",
  email: "Ada@Example.com",
  message: "We need a studio to rebuild our product site this quarter.",
  startedAt: 1_800_000_000_000,
  turnstileToken: "token-token-token",
  budget: "15k_50k",
};

function failure(payload: unknown) {
  const result = InquiryInput.safeParse(payload);
  if (result.success) throw new Error("expected the payload to be rejected");
  return result.error.issues;
}

describe("InquiryInput", () => {
  it("accepts a valid payload and normalises the email", () => {
    const result = InquiryInput.safeParse(valid);
    expect(result.success).toBe(true);
    expect(result.data?.email).toBe("ada@example.com");
  });

  it("accepts an empty honeypot", () => {
    expect(InquiryInput.safeParse({ ...valid, website: "" }).success).toBe(true);
  });

  it("rejects an unknown key", () => {
    const issues = failure({ ...valid, isAdmin: true });
    expect(issues).toEqual([expect.objectContaining({ code: "unrecognized_keys", keys: ["isAdmin"], path: [] })]);
  });

  it("rejects a missing email at ['email']", () => {
    const rest: Partial<typeof valid> = { ...valid };
    delete rest.email;
    expect(failure(rest).map((i) => i.path)).toEqual([["email"]]);
  });

  it("rejects a malformed email at ['email']", () => {
    expect(failure({ ...valid, email: "not-an-email" }).map((i) => i.path)).toEqual([["email"]]);
  });

  it("rejects a message shorter than 20 characters at ['message']", () => {
    expect(failure({ ...valid, message: "too short" }).map((i) => i.path)).toEqual([["message"]]);
    expect(InquiryInput.safeParse({ ...valid, message: "x".repeat(20) }).success).toBe(true);
  });

  it("rejects a filled honeypot at ['website']", () => {
    expect(failure({ ...valid, website: "https://spam.example" }).map((i) => i.path)).toEqual([["website"]]);
  });

  it("rejects an oversize name at ['name']", () => {
    expect(failure({ ...valid, name: "n".repeat(121) }).map((i) => i.path)).toEqual([["name"]]);
    expect(InquiryInput.safeParse({ ...valid, name: "n".repeat(120) }).success).toBe(true);
  });

  it("rejects a bad budget band at ['budget']", () => {
    expect(failure({ ...valid, budget: "a_million" }).map((i) => i.path)).toEqual([["budget"]]);
  });

  it("rejects HTML in a text field", () => {
    expect(failure({ ...valid, name: "<script>alert(1)</script>" }).map((i) => i.path)).toEqual([["name"]]);
  });
});
