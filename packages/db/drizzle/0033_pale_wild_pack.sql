ALTER TABLE "app"."desk_apps" ALTER COLUMN "approval_levels" SET DEFAULT 0;--> statement-breakpoint
UPDATE "app"."desk_apps" SET "approval_levels" = 0 WHERE "approval_levels" <> 0;
