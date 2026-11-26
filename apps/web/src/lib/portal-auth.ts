/**
 * Portal auth — DINONAKTIFKAN FASE-1 (Nathara HelpDesk, keputusan PM 2026-11-26).
 *
 * Tautan surel portal dimatikan total, diganti SSO (pengganti SSO portal =
 * keputusan susulan PM). Modul ini fail-closed:
 * - `getPortalTenant` / `requireOrgAdmin` → `notFound()` (portal menjawab 404,
 *   bukan halaman anonim yang bocor).
 * - `getPortalContact` / `verifyPortalToken` → `null` (tanpa sesi portal).
 * - Penerbit token (`portalToken`, `magicLinkToken`, `sessionToken`,
 *   `sendPortalMagicLink`) → throw (tidak pernah menerbitkan kredensial).
 * Tanpa secret apa pun di file ini. Tipe kembalian dipertahankan agar
 * pemanggil tetap ter-typecheck (implementasi selalu 404/null/throw).
 *
 * Migrasi: tautan surel dimatikan, diganti SSO.
 */
import { notFound } from "next/navigation";
import type { contacts, tenants } from "@openhelpdesk/db";
import type { getOrgAdminOrg } from "@/lib/portal-data";

export const PORTAL_COOKIE = "ohd_portal";

type Tenant = typeof tenants.$inferSelect;
type Contact = typeof contacts.$inferSelect;

export async function getPortalTenant(): Promise<Tenant | null> {
  notFound();
}

export async function getPortalContact(): Promise<{
  tenant: Tenant;
  contact: Contact;
} | null> {
  return null;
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
