/**
 * Auto-provision SSO — upsert `app.users` by `supabase_sub` (kolom aditif
 * migrasi `0030_sso_supabase_sub`) + audit log tiap login (sukses/gagal).
 *
 * Aturan (SA §4.5 + revisi human 0012 — Fallback E DIBATALKAN TOTAL):
 * - Email MUTLAK asli dari Lapis A (JWT terverifikasi) / Lapis B (userinfo
 *   self). NOL alamat palsu: `users.email NOT NULL` hanya menerima email asli.
 * - `sub` kosong → 403 `sub-missing`.
 * - email kosong/tak valid pasca A+B → 403 `email-missing` fail-closed:
 *   "hubungi admin — lengkapi email SSO". NOL akun dibuat, NOL tulis DB.
 * - Guard `admin/HELPDESK` tetap exact + default deny.
 * - Lookup `supabase_sub` → pakai baris yang ada; lookup email → tautkan
 *   `supabase_sub` sekali saja; tanpa baris → buat baru `admin`/`active`.
 */

import { and, eq } from "@openhelpdesk/db";
import { auditEvents, db, tenants, users } from "@openhelpdesk/db";
import { SSO_REQUIRED_ROLE, SSO_REQUIRED_SCOPE } from "./config";
import { denySsoAccess, normalizeEmail } from "./verify";

export type ProvisionInput = {
  sub: string;
  email: string;
  name: string | null;
  role: string;
  scope: string;
  /**
   * SA-HelpDesk 0014 §3.3 butir 6 — pembeda reason sukses untuk dasbor.
   * Opsional: cabang generik admin memakai `admin-login`; jalur lain memakai
   * reason bawaan. Tetap `{ sub, reason }`, TANPA email/PII di audit.
   */
  auditReason?: string;
};

/** Reason audit sukses — default tidak berubah bila caller tak mengirim override. */
function loginReason(input: ProvisionInput, fallback: string): string {
  return input.auditReason || fallback;
}

function guardOk(role: string, scope: string): boolean {
  return role === SSO_REQUIRED_ROLE && scope === SSO_REQUIRED_SCOPE;
}

async function auditLogin(input: {
  tenantId: string;
  userId: string | null;
  email: string;
  sub: string;
  ok: boolean;
  reason: string;
}): Promise<void> {
  try {
    await db.insert(auditEvents).values({
      tenantId: input.tenantId,
      actorType: "sso",
      actorId: input.userId,
      action: input.ok ? "sso.login.success" : "sso.login.denied",
      targetType: "user",
      targetId: input.userId,
      // Audit trail: `sub` + alasan saja (tanpa email/PII lain).
      after: { sub: input.sub, reason: input.reason },
    });
  } catch (err) {
    console.log(
      `[sso-audit] login ${input.ok ? "success" : "denied"} (${input.reason})`,
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * Provision + guard. Mengembalikan baris `users` lokal yang boleh masuk, atau
 * melempar `SsoAccessDeniedError` (→ 403 jelas + audit denied).
 *
 * Email MUTLAK harus asli hasil Lapis A/B — bila kosong, tolak di sini. NOL
 * fallback apa pun, NOL penulisan email palsu ke kolom `NOT NULL`.
 */
export async function provisionSsoUser(input: ProvisionInput) {
  const email = normalizeEmail(input.email);
  // SETIAP jalur deny wajib meninggalkan `sso-auth-reject reason=...`.
  if (!input.sub) denySsoAccess("sub-missing");
  if (!email) denySsoAccess("email-missing", input.sub);
  if (!guardOk(input.role, input.scope)) {
    // Nilai di sini SUDAH ternormalisasi verify → tak mungkin `claim-shape`.
    denySsoAccess(
      input.role !== SSO_REQUIRED_ROLE ? "role-mismatch" : "scope-missing",
      input.sub,
      "role-scope",
    );
  }

  const slug = process.env.DEFAULT_TENANT_SLUG?.trim() || "helpdesk";
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, slug));
  if (!tenant) denySsoAccess("tenant-missing", input.sub);

  const name =
    (input.name?.trim() || "").slice(0, 120) || email.split("@")[0] || "SSO User";

  // 1. sub sudah terpetakan → pakai.
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.supabaseSub, input.sub))
    .limit(1);
  if (existing) {
    if (existing.status === "disabled" || existing.tenantId !== tenant.id) {
      await auditLogin({
        tenantId: tenant.id,
        userId: existing.id,
        email,
        sub: input.sub,
        ok: false,
        reason: "akun nonaktif/tenant lain",
      });
      denySsoAccess("account-disabled", input.sub);
    }
    await db
      .update(users)
      .set({ email, name, ssoLastLoginAt: new Date(), lastSeenAt: new Date() })
      .where(eq(users.id, existing.id));
    await auditLogin({
      tenantId: tenant.id,
      userId: existing.id,
      email,
      sub: input.sub,
      ok: true,
      reason: loginReason(input, "sub sudah terpetakan"),
    });
    return { ...existing, email, name };
  }

  // 2. email asli dikenal, sub belum tertaut → tautkan sekali saja.
  const [byEmail] = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenant.id), eq(users.email, email)))
    .limit(1);
  if (byEmail) {
    const linked = byEmail.supabaseSub;
    if (linked && linked !== input.sub) {
      await auditLogin({
        tenantId: tenant.id,
        userId: byEmail.id,
        email,
        sub: input.sub,
        ok: false,
        reason: "email sudah terikat sub lain",
      });
      denySsoAccess("email-bound", input.sub);
    }
    if (byEmail.status === "disabled") {
      await auditLogin({
        tenantId: tenant.id,
        userId: byEmail.id,
        email,
        sub: input.sub,
        ok: false,
        reason: "akun nonaktif",
      });
      denySsoAccess("account-disabled", input.sub);
    }
    await db
      .update(users)
      .set({
        supabaseSub: input.sub,
        ssoScope: input.scope,
        ssoLastLoginAt: new Date(),
        name,
        status: "active",
        lastSeenAt: new Date(),
      })
      .where(eq(users.id, byEmail.id));
    await auditLogin({
      tenantId: tenant.id,
      userId: byEmail.id,
      email,
      sub: input.sub,
      ok: true,
      reason: loginReason(input, "tautkan supabase_sub sekali saja"),
    });
    return { ...byEmail, email, name };
  }

  // 3. Baru — HANYA email asli + guard admin/HELPDESK (dijamin di atas).
  const [created] = await db
    .insert(users)
    .values({
      tenantId: tenant.id,
      email,
      name,
      role: "admin",
      status: "active",
      supabaseSub: input.sub,
      ssoScope: input.scope,
      ssoLastLoginAt: new Date(),
    })
    .returning();
  if (!created) denySsoAccess("provision-failed", input.sub);
  await auditLogin({
    tenantId: tenant.id,
    userId: created.id,
    email,
    sub: input.sub,
    ok: true,
    reason: loginReason(input, "auto-provision admin/HELPDESK pertama"),
  });
  return created;
}

/**
 * SA-HelpDesk 0013 — peran untuk baris user portal BARU.
 * `users.role` adalah enum DB terkunci `owner|admin|agent|viewer`
 * (packages/db/src/schema/app.ts:48); `requester`/`portal` TIDAK tersedia dan
 * addendum melarang migrasi yang mengubah peran. `viewer` = bukan admin/agen,
 * tidak membawa hak antrean. Guard A1 tetap membaca role/scope dari sesi,
 * BUKAN dari kolom ini.
 */
export const SSO_PORTAL_ROLE = "viewer" as const;

/**
 * SA-HelpDesk 0013 §4.2 — provision portal (P1): TANPA guard role/scope.
 * Identitas tetap fail-closed persis seperti agen (sub/email asli, tenant,
 * disabled, email-bound). NOL tulis `role` untuk baris existing, NOL upgrade.
 * Sukses dicatat `sso.login.success` dengan reason `portal-login`; audit hanya
 * `{ sub, reason }` — TANPA email/PII.
 */
export async function provisionPortalUser(input: ProvisionInput) {
  const email = normalizeEmail(input.email);
  if (!input.sub) denySsoAccess("sub-missing");
  if (!email) denySsoAccess("email-missing", input.sub);
  // SENGAJA tidak ada guardOk(role, scope) — itu milik provisionSsoUser (agen).

  const slug = process.env.DEFAULT_TENANT_SLUG?.trim() || "helpdesk";
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, slug));
  if (!tenant) denySsoAccess("tenant-missing", input.sub);

  const name =
    (input.name?.trim() || "").slice(0, 120) || email.split("@")[0] || "SSO User";

  // 1. sub sudah terpetakan → pakai barisnya, role/scope DB tidak disentuh.
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.supabaseSub, input.sub))
    .limit(1);
  if (existing) {
    if (existing.status === "disabled" || existing.tenantId !== tenant.id) {
      await auditLogin({
        tenantId: tenant.id,
        userId: existing.id,
        email,
        sub: input.sub,
        ok: false,
        reason: "akun nonaktif/tenant lain",
      });
      denySsoAccess("account-disabled", input.sub);
    }
    await db
      .update(users)
      .set({ email, name, ssoLastLoginAt: new Date(), lastSeenAt: new Date() })
      .where(eq(users.id, existing.id));
    await auditLogin({
      tenantId: tenant.id,
      userId: existing.id,
      email,
      sub: input.sub,
      ok: true,
      reason: loginReason(input, "portal-login"),
    });
    return { ...existing, email, name };
  }

  // 2. email asli dikenal, sub belum tertaut → tautkan sekali saja.
  const [byEmail] = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenant.id), eq(users.email, email)))
    .limit(1);
  if (byEmail) {
    const linked = byEmail.supabaseSub;
    if (linked && linked !== input.sub) {
      await auditLogin({
        tenantId: tenant.id,
        userId: byEmail.id,
        email,
        sub: input.sub,
        ok: false,
        reason: "email sudah terikat sub lain",
      });
      denySsoAccess("email-bound", input.sub);
    }
    if (byEmail.status === "disabled") {
      await auditLogin({
        tenantId: tenant.id,
        userId: byEmail.id,
        email,
        sub: input.sub,
        ok: false,
        reason: "akun nonaktif",
      });
      denySsoAccess("account-disabled", input.sub);
    }
    // TIDAK menulis role maupun ssoScope pada baris existing.
    await db
      .update(users)
      .set({
        supabaseSub: input.sub,
        ssoLastLoginAt: new Date(),
        name,
        status: "active",
        lastSeenAt: new Date(),
      })
      .where(eq(users.id, byEmail.id));
    await auditLogin({
      tenantId: tenant.id,
      userId: byEmail.id,
      email,
      sub: input.sub,
      ok: true,
      reason: loginReason(input, "portal-login"),
    });
    return { ...byEmail, email, name };
  }

  // 3. Baru — peran portal `viewer`, scope asli dari klaim (bukan admin/HELPDESK palsu).
  const [created] = await db
    .insert(users)
    .values({
      tenantId: tenant.id,
      email,
      name,
      role: SSO_PORTAL_ROLE,
      status: "active",
      supabaseSub: input.sub,
      ssoScope: input.scope,
      ssoLastLoginAt: new Date(),
    })
    .returning();
  if (!created) denySsoAccess("provision-failed", input.sub);
  await auditLogin({
    tenantId: tenant.id,
    userId: created.id,
    email,
    sub: input.sub,
    ok: true,
    reason: loginReason(input, "portal-login"),
  });
  return created;
}

/** Guard kanonis: role == 'admin' AND scope == 'HELPDESK' (exact, default deny). */
export function isSsoAdmin(role: string, scope: string): boolean {
  return role === SSO_REQUIRED_ROLE && scope === SSO_REQUIRED_SCOPE;
}
