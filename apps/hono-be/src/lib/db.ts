/**
 * Check-dulu cluster Postgres SENTRAL (staging-postgres-18 / DB helpdesk /
 * role helpdesk_app). HANYA SELECT — tidak pernah CREATE/DROP/migrate.
 * Kredensial HANYA via DATABASE_URL dari file VPS (bukan hardcode).
 */
import { sql, db } from "@openhelpdesk/db";

export type CentralDbCheck = {
  ok: boolean;
  database: string;
  role: string;
  reason?: string;
};

export async function checkCentralDb(): Promise<CentralDbCheck> {
  try {
    const rows = (await db.execute(
      sql`select current_database() as database, current_user as role`,
    )) as unknown as Array<Record<string, unknown>>;
    const row = rows[0];
    const database = typeof row?.database === "string" ? row.database : "";
    const role = typeof row?.role === "string" ? row.role : "";
    if (!database || !role) {
      return { ok: false, database, role, reason: "identitas DB kosong" };
    }
    const expectedDb = process.env.EXPECTED_DB_NAME?.trim();
    const expectedRole = process.env.EXPECTED_DB_ROLE?.trim();
    if (expectedDb && database !== expectedDb) {
      return { ok: false, database, role, reason: "database tidak sesuai ekspektasi" };
    }
    if (expectedRole && role !== expectedRole) {
      return { ok: false, database, role, reason: "role tidak sesuai ekspektasi" };
    }
    return { ok: true, database, role };
  } catch (err) {
    return {
      ok: false,
      database: "",
      role: "",
      reason: err instanceof Error ? err.message : "check gagal",
    };
  }
}
