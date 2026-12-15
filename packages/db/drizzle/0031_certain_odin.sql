-- SA-0024 §10.4: ADITIF SAJA — kolom penghubung tiket tool_request ↔ layanan.
-- Catatan: `drizzle-kit generate` juga menghasilkan DROP schema `auth.*`
-- (drift lama: schema auth dihapus dari TS di e5bc4c6 tanpa migrasi).
-- DROP itu SENGAJA ditrim dari file ini — migrasi destruktif di luar scope
-- 0024. Snapshot 0031 tetap cocok dengan skema TS terkini.
ALTER TABLE "app"."desk_apps" ADD COLUMN "source_ticket_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."desk_apps" ADD CONSTRAINT "desk_apps_source_ticket_id_tickets_id_fk" FOREIGN KEY ("source_ticket_id") REFERENCES "app"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "desk_apps_source_ticket" ON "app"."desk_apps" USING btree ("source_ticket_id");
