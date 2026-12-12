-- Least-privilege access model. The application logs in as savriol_app (and Better Auth as savriol_auth).
-- savriol_app has NO table privileges of its own: each transaction switches to one of the group roles below.
-- Login roles are created in the Neon console (Neon manages their passwords); this file never sets a password.
-- Row-level security (step 1.9) narrows rows further. No GRANT ALL anywhere.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_anon') THEN
    CREATE ROLE app_anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_admin') THEN
    CREATE ROLE app_admin NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_worker') THEN
    CREATE ROLE app_worker NOLOGIN;
  END IF;
END
$$;--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'savriol_app') THEN
    ALTER ROLE savriol_app NOINHERIT NOBYPASSRLS;
    GRANT app_anon, app_admin, app_worker TO savriol_app;
  ELSE
    RAISE NOTICE 'role savriol_app does not exist on this database; create it in the Neon console and re-run the grants';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'savriol_auth') THEN
    ALTER ROLE savriol_auth NOBYPASSRLS;
  ELSE
    RAISE NOTICE 'role savriol_auth does not exist on this database; create it in the Neon console and re-run the grants';
  END IF;
END
$$;--> statement-breakpoint

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_anon, app_admin, app_worker;--> statement-breakpoint

-- app_anon: public reads, intake writes.
GRANT SELECT ON "case_studies", "media_assets" TO app_anon;--> statement-breakpoint
GRANT INSERT ON "inquiries", "outbox_events", "audit_logs" TO app_anon;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "idempotency_keys" TO app_anon;--> statement-breakpoint

-- app_admin: content and inquiry management.
GRANT SELECT, INSERT, UPDATE, DELETE ON "case_studies", "case_study_revisions", "media_assets", "inquiries" TO app_admin;--> statement-breakpoint
GRANT SELECT, INSERT ON "audit_logs" TO app_admin;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "outbox_events", "idempotency_keys" TO app_admin;--> statement-breakpoint
GRANT SELECT ON "webhook_receipts" TO app_admin;--> statement-breakpoint
-- Safe user columns only: never the session, account, 2FA secret or ban data.
GRANT SELECT ("id", "name", "email", "role", "two_factor_enabled", "created_at") ON "user" TO app_admin;--> statement-breakpoint

-- app_worker: outbox processing and webhook intake.
GRANT SELECT, UPDATE ON "outbox_events" TO app_worker;--> statement-breakpoint
GRANT SELECT ON "inquiries", "case_studies" TO app_worker;--> statement-breakpoint
GRANT UPDATE ("client_email_status", "founder_email_status", "updated_at") ON "inquiries" TO app_worker;--> statement-breakpoint
GRANT INSERT ON "webhook_receipts", "audit_logs" TO app_worker;--> statement-breakpoint

-- audit_logs.id is a GENERATED ALWAYS identity: inserting needs USAGE on its sequence.
GRANT USAGE ON SEQUENCE "audit_logs_id_seq" TO app_anon, app_admin, app_worker;--> statement-breakpoint

-- savriol_auth: Better Auth tables only.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'savriol_auth') THEN
    GRANT USAGE ON SCHEMA public TO savriol_auth;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "user", "session", "account", "verification", "two_factor", "passkey" TO savriol_auth;
  END IF;
END
$$;
