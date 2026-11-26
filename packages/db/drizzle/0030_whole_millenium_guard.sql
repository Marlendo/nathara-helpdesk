ALTER TABLE "app"."users" ADD COLUMN "supabase_sub" text;--> statement-breakpoint
ALTER TABLE "app"."users" ADD COLUMN "sso_last_login_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."users" ADD COLUMN "sso_scope" text;--> statement-breakpoint
CREATE UNIQUE INDEX "users_supabase_sub" ON "app"."users" USING btree ("supabase_sub");