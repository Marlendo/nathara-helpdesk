/**
 * Portal auth — identitas SSO via action bridge (Nathara HelpDesk).
 *
 * Tautan surel / magic-link dimatikan total (keputusan PM 2026-11-26). Yang
 * diubah di sini HANYA pembacaan identitas: `getPortalTenant` /
 * `getPortalContact` kini memakai header `x-sso-*` yang di-SET server-side oleh
 * `routes/actions.ts` untuk action yang masuk PORTAL_ACTIONS. Tetap fail-closed:
 * - Tanpa header `x-sso-email` → `null` / `notFound()` (agen tidak berubah).
 * - `requireOrgAdmin` → `notFound()` (hak approver organisasi TIDAK dibuka).
 * - `verifyPortalToken` → `null`; penerbit token (`portalToken`,
 *   `magicLinkToken`, `sessionToken`, `sendPortalMagicLink`) → throw.
 * Tanpa secret apa pun di file ini; NOL kredensial baru diterbitkan.
 */
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { and, contacts, db, eq, sql, type tenants } from "@openhelpdesk/db";
import { findOrCreateContact } from "@/lib/portal-write";
import { getTenantFromHeaders } from "@/lib/tenant";
import type { getOrgAdminOrg } from "@/lib/portal-data";

export const PORTAL_COOKIE = "ohd_portal";

type Tenant = typeof tenants.$inferSelect;
type Contact = typeof contacts.$inferSelect;

/** Email SSO asli — HANYA dari header yang di-SET server-side oleh action bridge. */
async function ssoEmail(): Promise<string> {
  const h = await headers();
  return (h.get("x-sso-email") ?? "").trim().toLowerCase();
}

/**
 * Jembatan identitas SSO → writer portal (open item SA-0013 §4, kini dijawab).
 * Tautan surel / magic-link TETAP mati: identitas tidak pernah dibaca dari
 * cookie `ohd_portal` lama, token, atau body FE. Tanpa header `x-sso-email`
 * semua helper di sini tetap fail-closed (null) — action agen tidak berubah.
 */
export async function getPortalTenant(): Promise<Tenant | null> {
  if (!(await ssoEmail())) return null;
  return getTenantFromHeaders().catch(() => null);
}

/**
 * Kontak portal = identitas SSO terverifikasi. Akun portal bersifat implisit
 * (PT-07): kontak dibuat sekali pada interaksi pertama, lalu dipakai ulang.
 */
export async function getPortalContact(): Promise<{
  tenant: Tenant;
  contact: Contact;
} | null> {
  const email = await ssoEmail();
  if (!email) return null;
  const tenant = await getPortalTenant();
  if (!tenant) return null;
  // Sama seperti loader `identity()`: cari kontak secara case-insensitive agar
  // email SSO yang ternormalisasi tidak membuat kontak ganda (tiket lama tetap
  // terlihat). Baru buat kontak bila benar-benar belum ada.
  const [existing] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.tenantId, tenant.id), sql`lower(${contacts.email}) = ${email}`))
    .limit(1);
  const contact = existing ?? (await findOrCreateContact(tenant.id, email));
  return contact ? { tenant, contact } : null;
}

export async function requireOrgAdmin(): Promise<{
  session: { tenant: Tenant; contact: Contact };
  org: NonNullable<Awaited<ReturnType<typeof getOrgAdminOrg>>>;
}> {
  notFound();
}

export async function sendPortalMagicLink(): Promise<never> {
  throw new Error("[portal] DINONAKTIFKAN fase-1 — diganti SSO.");
}

export function portalToken(): never {
  throw new Error("[portal] DINONAKTIFKAN fase-1 — diganti SSO.");
}

export function magicLinkToken(): never {
  throw new Error("[portal] DINONAKTIFKAN fase-1 — diganti SSO.");
}

export function sessionToken(): never {
  throw new Error("[portal] DINONAKTIFKAN fase-1 — diganti SSO.");
}

export async function verifyPortalToken(): Promise<null> {
  return null;
}

export async function portalSignOut(): Promise<void> {
  return;
}
