/**
 * Resolusi `app.people` untuk user portal SSO — planner MURNI (tanpa DB/IO),
 * dipakai `app/desk/session.ts` dan unit test regresi.
 *
 * Akar bug `/user/desk/request/<appId>`: provision P1 hanya menulis
 * `app.users` (+ `app.contacts` implisit lewat `findOrCreateContact`), TIDAK
 * `app.people`. Padahal `access_requests.person_id`, `access_grants.person_id`,
 * dan `previewCircuit`/`submitAccessRequest` semua mensyaratkan baris
 * `people` asli (manager/department/groups). Opsi "request menunjuk contact"
 * ditolak: FK-nya `NOT NULL` ke `people` — mengubahnya berarti migrasi +
 * rewiring circuit/grant/approval (risiko jauh lebih besar).
 *
 * Karena itu user portal sah DIPETAKAN ke `people` secara idempoten dari
 * identitas sesi yang sudah diverifikasi guard P1 (tenant + contact + email
 * asli + sub). Planner ini tidak pernah menebak penggabungan identitas:
 * bila email/sub sudah terikat ke `people` lain (contact berbeda), hasilnya
 * `unmappable` — fail-closed, pesan direktori hanya untuk kasus seperti itu.
 * Identitas tanpa email valid / tanpa contact juga `unmappable` (anon sudah
 * ditolak 401 lebih awal oleh guard; di sini hanya penjaga kedua).
 */

export type PortalPersonIdentity = {
  tenantId: string;
  contactId: string;
  /** Email SSO asli dari sesi (dinormalisasi di sini: trim + lowercase). */
  email: string;
  /** Nama kontak portal, bila ada — sumber nama people. */
  contactName?: string | null;
  /** Nama dari klaim SSO bila bridge menyediakannya (opsional). */
  name?: string | null;
  /** `sub` Supabase dari sesi — disimpan sebagai `externalId` people. */
  sub?: string | null;
  /** `app.users.id` dari sesi SSO — disimpan sebagai `people.userId` bila uuid. */
  userId?: string | null;
};

/** Baris `people` minimal yang relevan untuk keputusan pemetaan. */
export type ExistingPortalPerson = {
  id: string;
  contactId: string;
  email: string;
  externalId: string | null;
};

/** Hasil pencarian existing per kunci unik `people` (per tenant). */
export type PortalPersonExisting = {
  byContact?: ExistingPortalPerson | null;
  byEmail?: ExistingPortalPerson | null;
  byExternalId?: ExistingPortalPerson | null;
};

export type PortalPersonInsert = {
  tenantId: string;
  contactId: string;
  userId: string | null;
  email: string;
  name: string;
  title: null;
  department: null;
  managerId: null;
  externalId: string | null;
  status: "active";
  source: "manual";
};

export type PortalPersonPlan =
  | { action: "use"; personId: string }
  | { action: "create"; values: PortalPersonInsert }
  | { action: "unmappable"; reason: "missing_identity" | "identity_conflict" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizePortalEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

function displayName(identity: PortalPersonIdentity, email: string): string {
  const pick = (v: string | null | undefined) => (v ?? "").trim().slice(0, 120);
  return pick(identity.contactName) || pick(identity.name) || email.split("@")[0] || "SSO User";
}

/**
 * Keputusan pemetaan identitas sesi → baris `people`:
 * - sudah terpasang ke contact sesi ini → pakai (jalur lama, apa adanya);
 * - belum ada → buat baru dari identitas sesi (idempoten via unique index
 *   `people_tenant_contact` / `people_tenant_email` / `people_tenant_external`
 *   di lapisan DB);
 * - email atau sub sudah terikat ke contact lain → `unmappable` (admin yang
 *   menggabungkan, BUKAN kode ini menebak).
 */
export function planPortalPerson(identity: PortalPersonIdentity, existing: PortalPersonExisting): PortalPersonPlan {
  const email = normalizePortalEmail(identity.email);
  const tenantId = identity.tenantId.trim();
  const contactId = identity.contactId.trim();
  if (!tenantId || !contactId || !EMAIL_RE.test(email)) {
    return { action: "unmappable", reason: "missing_identity" };
  }

  const byContact = existing.byContact ?? null;
  if (byContact) {
    return byContact.contactId === contactId
      ? { action: "use", personId: byContact.id }
      : { action: "unmappable", reason: "identity_conflict" };
  }

  const byEmail = existing.byEmail ?? null;
  if (byEmail) {
    // Email unik per tenant: baris untuk email ini adalah orang yang sama,
    // tetapi hanya boleh dipakai bila terpasang ke contact sesi ini.
    return byEmail.contactId === contactId
      ? { action: "use", personId: byEmail.id }
      : { action: "unmappable", reason: "identity_conflict" };
  }

  const sub = (identity.sub ?? "").trim();
  const byExternal = existing.byExternalId ?? null;
  if (sub && byExternal) {
    return byExternal.contactId === contactId
      ? { action: "use", personId: byExternal.id }
      : { action: "unmappable", reason: "identity_conflict" };
  }

  const userId = (identity.userId ?? "").trim();
  return {
    action: "create",
    values: {
      tenantId,
      contactId,
      userId: UUID_RE.test(userId) ? userId : null,
      email,
      name: displayName(identity, email),
      title: null,
      department: null,
      managerId: null,
      externalId: sub || null,
      status: "active",
      source: "manual",
    },
  };
}
