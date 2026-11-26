/**
 * Resolusi sesi agen — SSO Supabase prod (pengganti Better Auth).
 *
 * Migrasi: Better Auth dimatikan, diganti SSO. `resolveAgent` membaca cookie
 * sesi aplikasi `ohd-sso` (HMAC + expiry, dibuat saat callback SSO sukses),
 * lalu tenant → `app.users` via id sesi. Guard `admin/HELPDESK` exact-match
 * ditegakkan di pemanggil (layout/guard + `isSsoAdmin`); default deny.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, tenants, users } from "@openhelpdesk/db";
import { readSsoSession, type SsoSession } from "./sso/session";

export type CurrentAgent = {
  tenant: typeof tenants.$inferSelect;
  agent: typeof users.$inferSelect;
  sessionEmail: string;
  sso: SsoSession;
};

type Resolution =
  | { status: "ok"; value: CurrentAgent }
  | { status: "anonymous" }
  | { status: "not-member" };

async function resolveAgent(): Promise<Resolution> {
  const h = await headers();
  const sso = readSsoSession(h.get("cookie"));
  if (!sso) return { status: "anonymous" };

  const slug = h.get("x-tenant-slug");
  if (!slug) throw new Error("Tenant not resolved by the middleware.");

  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, slug));
  if (!tenant) return { status: "anonymous" };

  const [agent] = await db.select().from(users).where(eq(users.id, sso.userId));
  if (!agent || agent.tenantId !== tenant.id || agent.status === "disabled") {
    return { status: "not-member" };
  }

  return { status: "ok", value: { tenant, agent, sessionEmail: sso.email, sso } };
}

/** Pages: sesi SSO + keanggotaan workspace, selain itu redirect ke /login. */
export async function requireAgent(): Promise<CurrentAgent> {
  const res = await resolveAgent();
  if (res.status === "anonymous") redirect("/login");
  if (res.status === "not-member") redirect("/login?error=not-a-member");
  return res.value;
}

/** API routes: resolusi sama, tapi null (→ 401) alih-alih redirect. */
export async function apiAgent(): Promise<CurrentAgent | null> {
  const res = await resolveAgent();
  return res.status === "ok" ? res.value : null;
}

/**
 * Apakah peran boleh mengelola workspace?
 *
 * Owner dan Admin. Batas yang dipakai layar settings; SSO hanya memprovision
 * `admin` (klaim prod exact), `owner` tetap via jalur yang sudah ada.
 */
export function isManager(role: string): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Guard untuk server actions manajemen. THROW bila peran tak berhak (bukan
 * redirect): action yang dipanggil peran tanpa hak adalah percobaan.
 */
export async function requireManager(): Promise<CurrentAgent> {
  const current = await requireAgent();
  if (!isManager(current.agent.role)) {
    const { getT } = await import("@/i18n/server");
    const t = await getT();
    throw new Error(t("app.settings.shell.managerOnly"));
  }
  return current;
}
