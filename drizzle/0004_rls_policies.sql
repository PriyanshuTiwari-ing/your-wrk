-- Row-level security: every table denies by default; each policy below opens exactly one door.
-- FORCE applies the policies to the table owner too. Roles with no policy for a command see no rows.
-- Consequence: app_anon cannot SELECT inquiries or outbox_events, so anon inserts must not use RETURNING.

ALTER TABLE "case_studies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "case_studies" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "case_study_revisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "case_study_revisions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "media_assets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "media_assets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inquiries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inquiries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "idempotency_keys" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "outbox_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "outbox_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "webhook_receipts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "session" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "verification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "verification" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "two_factor" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "two_factor" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "passkey" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "passkey" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "case_studies_anon_select" ON "case_studies" FOR SELECT TO app_anon USING (status = 'published' AND deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY "case_studies_worker_select" ON "case_studies" FOR SELECT TO app_worker USING (true);--> statement-breakpoint
CREATE POLICY "case_studies_admin_all" ON "case_studies" FOR ALL TO app_admin USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "case_study_revisions_admin_all" ON "case_study_revisions" FOR ALL TO app_admin USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "media_assets_anon_select" ON "media_assets" FOR SELECT TO app_anon USING (upload_status = 'verified');--> statement-breakpoint
CREATE POLICY "media_assets_admin_all" ON "media_assets" FOR ALL TO app_admin USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "inquiries_anon_insert" ON "inquiries" FOR INSERT TO app_anon WITH CHECK (status = 'new' AND version = 1);--> statement-breakpoint
CREATE POLICY "inquiries_admin_select" ON "inquiries" FOR SELECT TO app_admin USING (true);--> statement-breakpoint
CREATE POLICY "inquiries_admin_insert" ON "inquiries" FOR INSERT TO app_admin WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "inquiries_admin_update" ON "inquiries" FOR UPDATE TO app_admin USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "inquiries_admin_delete" ON "inquiries" FOR DELETE TO app_admin USING (true);--> statement-breakpoint
CREATE POLICY "inquiries_worker_select" ON "inquiries" FOR SELECT TO app_worker USING (true);--> statement-breakpoint
CREATE POLICY "inquiries_worker_update" ON "inquiries" FOR UPDATE TO app_worker USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "idempotency_keys_anon_select" ON "idempotency_keys" FOR SELECT TO app_anon USING (scope LIKE 'public:%');--> statement-breakpoint
CREATE POLICY "idempotency_keys_anon_insert" ON "idempotency_keys" FOR INSERT TO app_anon WITH CHECK (scope LIKE 'public:%');--> statement-breakpoint
CREATE POLICY "idempotency_keys_anon_update" ON "idempotency_keys" FOR UPDATE TO app_anon USING (scope LIKE 'public:%') WITH CHECK (scope LIKE 'public:%');--> statement-breakpoint
CREATE POLICY "idempotency_keys_admin_all" ON "idempotency_keys" FOR ALL TO app_admin USING (scope LIKE 'admin:%') WITH CHECK (scope LIKE 'admin:%');--> statement-breakpoint
CREATE POLICY "outbox_events_anon_insert" ON "outbox_events" FOR INSERT TO app_anon WITH CHECK (status = 'pending' AND attempts = 0);--> statement-breakpoint
CREATE POLICY "outbox_events_admin_select" ON "outbox_events" FOR SELECT TO app_admin USING (true);--> statement-breakpoint
CREATE POLICY "outbox_events_admin_update" ON "outbox_events" FOR UPDATE TO app_admin USING (true) WITH CHECK (status IN ('pending','dead'));--> statement-breakpoint
CREATE POLICY "outbox_events_worker_select" ON "outbox_events" FOR SELECT TO app_worker USING (true);--> statement-breakpoint
CREATE POLICY "outbox_events_worker_update" ON "outbox_events" FOR UPDATE TO app_worker USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "webhook_receipts_worker_insert" ON "webhook_receipts" FOR INSERT TO app_worker WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "webhook_receipts_admin_select" ON "webhook_receipts" FOR SELECT TO app_admin USING (true);--> statement-breakpoint
CREATE POLICY "audit_logs_anon_insert" ON "audit_logs" FOR INSERT TO app_anon WITH CHECK (actor_type = 'anonymous');--> statement-breakpoint
CREATE POLICY "audit_logs_worker_insert" ON "audit_logs" FOR INSERT TO app_worker WITH CHECK (actor_type = 'system');--> statement-breakpoint
CREATE POLICY "audit_logs_admin_insert" ON "audit_logs" FOR INSERT TO app_admin WITH CHECK (actor_type = 'admin' AND actor_id = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "audit_logs_admin_select" ON "audit_logs" FOR SELECT TO app_admin USING (true);--> statement-breakpoint
CREATE POLICY "user_admin_select" ON "user" FOR SELECT TO app_admin USING (true);--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'savriol_auth') THEN
    CREATE POLICY "user_auth_all" ON "user" FOR ALL TO savriol_auth USING (true) WITH CHECK (true);
    CREATE POLICY "session_auth_all" ON "session" FOR ALL TO savriol_auth USING (true) WITH CHECK (true);
    CREATE POLICY "account_auth_all" ON "account" FOR ALL TO savriol_auth USING (true) WITH CHECK (true);
    CREATE POLICY "verification_auth_all" ON "verification" FOR ALL TO savriol_auth USING (true) WITH CHECK (true);
    CREATE POLICY "two_factor_auth_all" ON "two_factor" FOR ALL TO savriol_auth USING (true) WITH CHECK (true);
    CREATE POLICY "passkey_auth_all" ON "passkey" FOR ALL TO savriol_auth USING (true) WITH CHECK (true);
  ELSE
    RAISE NOTICE 'role savriol_auth does not exist; auth table policies were not created';
  END IF;
END
$$;
