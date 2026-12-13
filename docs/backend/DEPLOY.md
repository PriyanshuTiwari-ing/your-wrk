# Deploy notes (backend)

## Resend delivery webhook

| | |
|---|---|
| **URL** | `<APP_URL>/api/webhooks/resend`, for example `https://savriol.com/api/webhooks/resend` |
| **Method** | `POST`, JSON, signed with Svix |
| **Events to enable** | `email.delivered`, `email.bounced`, `email.complained`. Nothing else is needed: any other type that arrives is acknowledged (200) and ignored. |
| **Signing secret** | Copy it from the webhook's page in the Resend dashboard (it starts with `whsec_`) into `RESEND_WEBHOOK_SECRET`. Without it the endpoint answers `503` and Resend retries. |

### What the endpoint does

1. Checks the `svix-id`, `svix-timestamp` and `svix-signature` headers and verifies the signature over the raw body; the Svix library also rejects timestamps outside its tolerance (5 minutes). Anything wrong is a bare `401 {"error":"unauthorized"}`.
2. Rate limits per provider (`webhook`: 300 per minute) **after** verification, so forged requests cannot use up the budget real deliveries need. The generic per-IP limiter in `proxy.ts` and the origin checks skip `/api/webhooks`.
3. Records the delivery once, keyed by `svix-id`, and updates the email status from the tags set when the email was sent (`inquiry_id`, `kind`). A repeat of the same `svix-id` answers `200` and changes nothing.
4. Answers within the request. It makes no outbound calls.

Failure behaviour, which Resend's retries rely on: a missing secret, a missing event store or a database failure answers `503` or `500` and commits nothing, so the event is processed when Resend retries. A verified payload this code does not recognise is acknowledged with `200` and logged, since a retry could never succeed.

### Status: not live until the database layer exists

The signature check, rate limit, body cap, event mapping and dedupe contract are in place and tested. **Persistence is not wired**: this repository has no database yet, so `lib/webhooks/resend-store.ts` exports `resendEventStore = null` and a correctly signed delivery gets `503` (Resend retries for a while, then marks it failed). Do not enable the webhook in production until that store is implemented. The contract is in the header of that file: one transaction as `app_worker` that inserts into `webhook_receipts (provider, event_id)` with `ON CONFLICT DO NOTHING`, and only if a row went in, calls `setEmailStatus` and writes the system audit row.

The tag names `inquiry_id` and `kind` are an assumption (the sender from step 2.7 is not in this repository). They are constants in `lib/webhooks/resend.ts` (`TAG_INQUIRY`, `TAG_KIND`); change them to match the sender.

### Testing it

- Resend dashboard, webhook, "Send test event". Until the store is wired, expect `503`.
- Locally, sign a payload with the same library: `new Webhook(secret).sign(msgId, new Date(), body)` returns the `svix-signature` value; send it with `svix-id: <msgId>` and `svix-timestamp: <unix seconds>`.
