/**
 * Auto-provision SSO — upsert `app.users` by `supabase_sub` (kolom aditif
 * migrasi `0030_sso_supabase_sub`) + audit log tiap login (sukses/gagal).
 *
 * Aturan (SA §4.5):
 * - Lookup `supabase_sub` → pakai baris yang ada.
 * - Lookup email → tautkan `supabase_sub` (sekali saja).
 * - Tanpa baris → buat baru HANYA bila klaim memenuhi guard admin/HELPDESK,
 *   role lokal `admin`, status `active`, tenant = tenant aktif.
 * - Email kosong → tolak provision. Nama kosong → prefix email.
 * - Selain guard → tolak (default deny), akun terprovision TANPA akses tidak
 *   dibuat otomatis — tolak di guard dengan 403 jelas.
 */

import { and, eq } from "@openhelpdesk/db";
import { auditEvents, db, tenants, users } from "@openhelpdesk/db";
import { SSO_REQUIRED_ROLE, SSO_REQUIRED_SCOPE } from "./config";
import { ssoAuthReject } from "./reject-log";
import { SsoAccessDeniedError } from "./verify";

export type ProvisionInput = {
  sub: string;
  email: string;
  name: string | null;
  role: string;
  scope: string;
};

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
 */
export async function provisionSsoUser(input: ProvisionInput) {
  const email = input.email.trim().toLowerCase();
  if (!input.sub) throw new SsoAccessDeniedError("sub kosong");
  if (!email) throw new SsoAccessDeniedError("email IdP kosong", input.sub);
  if (!guardOk(input.role, input.scope)) {
    // Nilai di sini SUDAH ternormalisasi verify → tak mungkin `claim-shape`.
    ssoAuthReject("role-scope", {
      reason: input.role !== SSO_REQUIRED_ROLE ? "role-mismatch" : "scope-missing",
    });
    throw new SsoAccessDeniedError("klaim role/scope bukan admin+HELPDESK exact", input.sub);
  }

  const slug = process.env.DEFAULT_TENANT_SLUG?.trim() || "helpdesk";
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, slug));
  if (!tenant) throw new SsoAccessDeniedError(`tenant "${slug}" tidak ada`, input.sub);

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
      throw new SsoAccessDeniedError("akun nonaktif", input.sub);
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
      reason: "sub sudah terpetakan",
    });
    return { ...existing, email, name };
  }

  // 2. email dikenal, sub belum tertaut → tautkan sekali saja.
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
      throw new SsoAccessDeniedError("email sudah terikat akun lain", input.sub);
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
      throw new SsoAccessDeniedError("akun nonaktif", input.sub);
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
      reason: "tautkan supabase_sub sekali saja",
    });
    return { ...byEmail, email, name };
  }

  // 3. Baru — HANYA klaim admin/HELPDESK (dijamin guard di atas).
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
  if (!created) throw new SsoAccessDeniedError("provisioning gagal", input.sub);
  await auditLogin({
    tenantId: tenant.id,
    userId: created.id,
    email,
    sub: input.sub,
    ok: true,
    reason: "auto-provision admin/HELPDESK pertama",
  });
  return created;
}

/** Guard kanonis: role == 'admin' AND scope == 'HELPDESK' (exact, default deny). */
export function isSsoAdmin(role: string, scope: string): boolean {
  return role === SSO_REQUIRED_ROLE && scope === SSO_REQUIRED_SCOPE;
}
