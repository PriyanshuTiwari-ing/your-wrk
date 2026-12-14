import "server-only";
import { render } from "@react-email/components";
import { Resend } from "resend";
import { getEnv } from "@/env";
import type { ReactElement } from "react";

/**
 * Sends one email through Resend, with an idempotency key and a hard timeout.
 *
 * Never throws, and never returns or logs a recipient, a body, a provider message or the API key: the result
 * carries only whether to retry and a short machine-readable reason (Resend's error name, or timeout/network).
 * Retry policy for the outbox worker: 429 and 5xx and timeouts are retryable; any other 4xx is not.
 */

const TIMEOUT_MS = 3500;

export type SendEmailInput = {
  to: string | string[];
  /** Where a reply goes. Left out, replies go to the sender address. */
  replyTo?: string;
  subject: string;
  react: ReactElement;
  /** The plain-text alternative. Required: it is also what spam filters and screen readers lean on. */
  text: string;
  /** Resend de-duplicates sends with the same key for 24 hours. Use a stable value, such as the outbox event id. */
  idempotencyKey: string;
  /** Resend tags. Names and values may use letters, digits, `_` and `-`; anything else is replaced with `_`. */
  tags?: Record<string, string>;
};

export type SendEmailResult = { ok: true; id: string } | { ok: false; retryable: boolean; reason: string };

let client: { key: string; resend: Resend } | undefined;

function resendFor(apiKey: string): Resend {
  if (client?.key !== apiKey) client = { key: apiKey, resend: new Resend(apiKey) };
  return client.resend;
}

const tagText = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256);

/** Concurrent requests with one key are asked to be retried; the other 4xx codes are final. */
export function isRetryable(statusCode: number | null, name: string): boolean {
  if (statusCode === null) return true;
  if (statusCode === 429 || statusCode >= 500) return true;
  return name === "concurrent_idempotent_requests";
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const { to, replyTo, subject, react, text, idempotencyKey, tags } = input;
  try {
    const env = getEnv();
    const html = await render(react);
    const { data, error } = await resendFor(env.RESEND_API_KEY).emails.send(
      {
        from: env.EMAIL_FROM,
        to,
        ...(replyTo ? { replyTo } : {}),
        subject,
        html,
        text,
        ...(tags
          ? { tags: Object.entries(tags).map(([name, value]) => ({ name: tagText(name), value: tagText(value) })) }
          : {}),
      },
      { idempotencyKey, signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    if (error) return { ok: false, retryable: isRetryable(error.statusCode, error.name), reason: error.name };
    const id = (data as { id?: string } | null)?.id;
    if (!id) return { ok: false, retryable: true, reason: "empty_response" };
    return { ok: true, id };
  } catch (caught) {
    // Name only: a fetch error's message can carry the request URL or connection details.
    const name = caught instanceof Error ? caught.name : "unknown";
    return { ok: false, retryable: true, reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }
}
