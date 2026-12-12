CREATE TYPE "public"."content_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."upload_status" AS ENUM('pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TABLE "case_studies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"client_name" text,
	"year" integer,
	"status" "content_status" DEFAULT 'draft' NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"tech_tags" text[] DEFAULT '{}' NOT NULL,
	"content" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"cover_media_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"domain" text,
	"role" text,
	"is_sample" boolean DEFAULT false NOT NULL,
	"visual" text NOT NULL,
	"live_url" text,
	"repo_url" text,
	"demo_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_studies_slug_unique" UNIQUE("slug"),
	CONSTRAINT "case_studies_slug_check" CHECK ("case_studies"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "case_studies_content_check" CHECK (jsonb_typeof("case_studies"."content") = 'object'),
	CONSTRAINT "case_studies_version_check" CHECK ("case_studies"."version" > 0),
	CONSTRAINT "case_studies_visual_check" CHECK ("case_studies"."visual" in ('storefront', 'dashboard', 'pipeline')),
	CONSTRAINT "case_studies_published_at_check" CHECK ("case_studies"."status" <> 'published' or "case_studies"."published_at" is not null),
	CONSTRAINT "case_studies_urls_check" CHECK (("case_studies"."live_url" is null or "case_studies"."live_url" ~ '^https://[^[:space:]]+$')
        and ("case_studies"."repo_url" is null or "case_studies"."repo_url" ~ '^https://[^[:space:]]+$')
        and ("case_studies"."demo_url" is null or "case_studies"."demo_url" ~ '^https://[^[:space:]]+$'))
);
--> statement-breakpoint
CREATE TABLE "case_study_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_study_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_study_revisions_case_study_version_unique" UNIQUE("case_study_id","version"),
	CONSTRAINT "case_study_revisions_snapshot_check" CHECK (jsonb_typeof("case_study_revisions"."snapshot") = 'object')
);
--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"r2_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"width" integer,
	"height" integer,
	"alt" text,
	"sha256_hex" char(64),
	"upload_status" "upload_status" DEFAULT 'pending' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_assets_r2_key_unique" UNIQUE("r2_key"),
	CONSTRAINT "media_assets_byte_size_check" CHECK ("media_assets"."byte_size" > 0 and "media_assets"."byte_size" <= 8388608),
	CONSTRAINT "media_assets_sha256_hex_check" CHECK ("media_assets"."sha256_hex" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "case_studies" ADD CONSTRAINT "case_studies_cover_media_id_media_assets_id_fk" FOREIGN KEY ("cover_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_study_revisions" ADD CONSTRAINT "case_study_revisions_case_study_id_case_studies_id_fk" FOREIGN KEY ("case_study_id") REFERENCES "public"."case_studies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_study_revisions" ADD CONSTRAINT "case_study_revisions_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_studies_published_order_idx" ON "case_studies" USING btree ("display_order","id") WHERE "case_studies"."status" = 'published' and "case_studies"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "case_studies_tech_tags_gin_idx" ON "case_studies" USING gin ("tech_tags");