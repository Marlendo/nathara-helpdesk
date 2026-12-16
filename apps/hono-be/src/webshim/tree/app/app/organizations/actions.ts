"use server";

import { revalidatePath } from "next/cache";
import { contactOrganizations, contacts, db, orgAdminGrants, organizations } from "@openhelpdesk/db";
import { and, eq, ilike, not } from "@/lib/orm-shim";
import { requireAgent } from "@/lib/session";

/**
 * SA-0028 — permukaan organisasi agen: domain matching DIHAPUS dari UI/aksi
 * (form Tambah/Hapus domain + cabang domain `createOrganization` dikill
 * atomik: export dicabut → rute bridge 404, manifest dibersihkan).
 * Kolom `organizations.email_domains` TETAP di DB dan jalur otomatis lain
 * (mail ingest, import, auto-attach, API v1, portal SSO) tidak disentuh.
 * Anggota organisasi kini dikelola dari halaman detail (pilih dari Kontak);
 * catatan + tiket bersama juga berpindah ke detail.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Addendum 0018 §3.1 — hasil create: `{id}` sukses, `{ok:false,code,error}` gagal. */
type CreateOrgResult =
  | { id: string }
  | { ok: false; code: "invalid-name" | "duplicate-name"; error: string };

type OrgMemberResult =
  | { ok: true }
  | { ok: false; code: "invalid-member" | "duplicate-member" | "member-not-found"; error: string };

/** "Request sharing" (AG-08 / PT-05). Toggle kini di halaman detail (SA-0028). */
export async function toggleOrgSharedTickets(formData: FormData) {
  const { tenant } = await requireAgent();
  const organizationId = String(formData.get("organizationId"));
  await db
    .update(organizations)
    .set({ sharedTickets: not(organizations.sharedTickets) })
    .where(and(eq(organizations.tenantId, tenant.id), eq(organizations.id, organizationId)));
  revalidatePath("/app/organizations");
  revalidatePath("/app/organizations/[id]", "page");
}

/** Kolom catatan organisasi — dibaca/disimpan dari halaman detail (SA-0028). */
export async function updateOrgNotes(formData: FormData) {
  const { tenant } = await requireAgent();
  const organizationId = String(formData.get("organizationId"));
  const notes = String(formData.get("notes") ?? "").trim();
  await db
    .update(organizations)
    .set({ notes: notes || null })
    .where(and(eq(organizations.tenantId, tenant.id), eq(organizations.id, organizationId)));
  revalidatePath("/app/organizations");
  revalidatePath("/app/organizations/[id]", "page");
}

/**
 * SA-0028 §3.3 — tambah anggota dari data Kontak.
 *
 * Guard A1 dua lapis: bridge `requireSso` + `csrfGuard`, lalu `requireAgent()`
 * di sini (BUKAN `requireDeskAgent` — helper Desk dengan entitlement berbeda,
 * SEC-0028 F3). Tenant DIPAKSA dari sesi; org DAN kontak wajib milik tenant
 * yang sama sebelum insert (PK `contact_organizations` tidak membawa
 * tenant di pasangan kuncinya). Duplikat ditolak ramah via
 * `onConflictDoNothing` — bukan 500.
 */
export async function addOrganizationMember(formData: FormData): Promise<OrgMemberResult> {
  const { tenant } = await requireAgent();
  const organizationId = String(formData.get("organizationId") ?? "").trim();
  const contactId = String(formData.get("contactId") ?? "").trim();
  if (!UUID_RE.test(organizationId) || !UUID_RE.test(contactId)) {
    return { ok: false, code: "invalid-member", error: "Pilih kontak yang valid." };
  }

  const [org] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(eq(organizations.tenantId, tenant.id), eq(organizations.id, organizationId)));
  const [contact] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.tenantId, tenant.id), eq(contacts.id, contactId)));
  if (!org || !contact) {
    return { ok: false, code: "invalid-member", error: "Kontak tidak ditemukan." };
  }

  const [link] = await db
    .insert(contactOrganizations)
    .values({ tenantId: tenant.id, contactId, organizationId })
    .onConflictDoNothing()
    .returning({ contactId: contactOrganizations.contactId });
  if (!link) {
    return { ok: false, code: "duplicate-member", error: "Kontak sudah menjadi anggota." };
  }

  revalidatePath("/app/organizations");
  revalidatePath("/app/organizations/[id]", "page");
  return { ok: true };
}

/**
 * SA-0028 §3.4 + keputusan PM F2 (SEC-0028) — hapus anggota HANYA link-nya;
 * kontak, tiket, dan catatan tidak disentuh. Dalam transaksi yang sama,
 * baris `org_admin_grants` untuk kontak+organisasi ini ikut dicabut (grant
 * lain tidak disentuh) agar mantan anggota yang memegang grant admin portal
 * benar-benar kehilangan akses org-admin. Grant hanya dicabut bila baris
 * keanggotaan benar-benar terhapus.
 */
export async function removeOrganizationMember(formData: FormData): Promise<OrgMemberResult> {
  const { tenant } = await requireAgent();
  const organizationId = String(formData.get("organizationId") ?? "").trim();
  const contactId = String(formData.get("contactId") ?? "").trim();
  if (!UUID_RE.test(organizationId) || !UUID_RE.test(contactId)) {
    return { ok: false, code: "invalid-member", error: "Pilih kontak yang valid." };
  }

  const outcome = await db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(contactOrganizations)
      .where(
        and(
          eq(contactOrganizations.tenantId, tenant.id),
          eq(contactOrganizations.organizationId, organizationId),
          eq(contactOrganizations.contactId, contactId),
        ),
      )
      .returning({ contactId: contactOrganizations.contactId });
    if (!deleted) return null;
    await tx
      .delete(orgAdminGrants)
      .where(
        and(
          eq(orgAdminGrants.tenantId, tenant.id),
          eq(orgAdminGrants.organizationId, organizationId),
          eq(orgAdminGrants.contactId, contactId),
        ),
      );
    return deleted;
  });
  if (!outcome) {
    return { ok: false, code: "member-not-found", error: "Anggota tidak ditemukan." };
  }

  revalidatePath("/app/organizations");
  revalidatePath("/app/organizations/[id]", "page");
  return { ok: true };
}

/**
 * Addendum 0018 — tombol "+ Organisasi" benar-benar menyimpan.
 *
 * Guard A1 exact lewat `requireAgent()` (anon → 401, non-admin → 403 oleh bridge),
 * tenant DIPAKSA dari sesi. Sengaja TANPA `redirect`: FE menambah `?selected=<id>`
 * sendiri dari `{ id }`, tetap di halaman (SA-0018 §3.1 / §5).
 * SA-0028: cabang domain dihapus; `email_domains` memakai default `'{}'`.
 */
export async function createOrganization(formData: FormData): Promise<CreateOrgResult> {
  const { tenant } = await requireAgent();
  const name = String(formData.get("name") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim() || null;

  if (name.length < 2) {
    return { ok: false, code: "invalid-name", error: "Nama wajib diisi." };
  }

  // NOL unique DDL pada name: duplikat ditolak ramah, bukan 500.
  const [duplicate] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(eq(organizations.tenantId, tenant.id), ilike(organizations.name, name)));
  if (duplicate) {
    return { ok: false, code: "duplicate-name", error: "Organisasi dengan nama ini sudah ada." };
  }

  const [created] = await db
    .insert(organizations)
    .values({ tenantId: tenant.id, name, notes })
    .returning({ id: organizations.id });

  revalidatePath("/app/organizations");
  return { id: created!.id };
}
