# Health probes

Two endpoints for monitors. Neither shows a hostname, port, version, driver message or connection string, to anyone.

| Endpoint | Who | Answer |
|---|---|---|
| `GET /api/health` | anyone | `200 {"status":"ok"}`. No I/O: a database or Redis outage never makes a monitor restart a healthy server. |
| `GET /api/health/ready` | anyone | `200 {"status":"ok"}` or `503 {"status":"degraded"}`. |
| `GET /api/health/ready` with `Authorization: Bearer <CRON_SECRET>` | monitors | Same status code, plus `db`, `redis` (`"ok"`/`"fail"`) and `outboxLagSeconds` (a number, `null` when the outbox could not be read). |

Both send `Cache-Control: no-store` and are always rendered at request time (`next build` lists them as dynamic and runs no check).

## What "ready" means

All three must pass, each with its own 2 s deadline, run in parallel (so the slowest answer is 2 s, not 6 s):

1. **Database**: `select 1` as the login role (`appDbForHealth`).
2. **Redis**: `PING` answers `PONG`.
3. **Outbox**: no *due* pending event is more than 15 minutes overdue (`OUTBOX_MAX_LAG_SECONDS` in `server/health.ts`). Read as `app_worker`, so no owner connection is involved.

The outbox lag counts from `next_attempt_at`, not `created_at`. Emails go out at request time (`after()`); the cron in `vercel.json` runs once a day as a safety net. An event waiting out a retry backoff is not lag; one that is due and still pending means the request-time run failed. Processing, done and dead events are not counted.

## Behaviour to know

- **The result is shared for 5 s.** Probes are exempt from rate limiting, so repeated anonymous calls reuse one result instead of each running three checks. After Redis or the database goes down, `/ready` can take up to 5 s to say so.
- **Not rate limited, no session redirect.** `proxy.ts` returns early for `/api/health` and `/api/health/*`, so an alert cannot be throttled away.
- **Failures are logged by check name and error class only** (`{"check":"redis","errorName":"TypeError"}`).
- The bearer comparison is `server/security/cron-auth.ts`, shared with `/api/cron/outbox`.

## Tests

`tests/unit/health.test.ts` (decisions, deadlines, no leaks, shared result), `tests/integration/health.test.ts` (real Postgres and Redis, real overdue rows), `tests/integration/health-down.test.ts` (Redis and database unreachable: 503, inside the deadline, nothing leaked), and the exemption in `tests/integration/rate-limit.test.ts`.
