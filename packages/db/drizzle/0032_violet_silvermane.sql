ALTER TABLE "app"."access_grants" ALTER COLUMN "tier_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."access_requests" ALTER COLUMN "tier_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."access_grants" ADD COLUMN "delivery_note" text;