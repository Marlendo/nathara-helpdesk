"use server";

/**
 * Menerima undangan agen (ST-02) — TANPA password (Better Auth dimatikan).
 *
 * Token HMAC membuktikan kontrol atas alamat email; undangan yang valid
 * mengaktifkan baris `app.users` (invited → active). Masuk workspace tetap via
 * SSO (`supabase_sub` ditautkan saat login SSO pertama via email).
 */
import { redirect } from "next/navigation";
import { db, users } from "@openhelpdesk/db";
import { and, eq } from "@/lib/orm-shim";
import { getTenantFromHeaders } from "@/lib/tenant";
import { verifyInviteToken } from "@/lib/invite-token";

export async function acceptInvite(formData: FormData) {
  const tenant = await getTenantFromHeaders();
  if (!tenant) redirect("/login");

  const token = String(formData.get("token") ?? "");
  const userId = verifyInviteToken(tenant.id, token);
  if (!userId) redirect(`/invite/${encodeURIComponent(token)}?error=invalid`);

  const [invited] = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenant.id), eq(users.id, userId)));
  if (!invited) redirect(`/invite/${encodeURIComponent(token)}?error=invalid`);
  if (invited.status === "active") redirect("/login?accepted=1");
  if (invited.status === "disabled") redirect("/login?error=not-a-member");

  const name = String(formData.get("name") ?? "").trim().slice(0, 80) || invited.name;

  // Tanpa identitas password: aktivasi = status + nama. Sesi masuk dibuat
  // saat login SSO (provision menautkan via email).
  await db
    .update(users)
    .set({ status: "active", name })
    .where(and(eq(users.tenantId, tenant.id), eq(users.id, invited.id)));

  redirect("/login?accepted=1");
}

/** Aktivasi langsung bila sesi SSO sudah terbuka di alamat yang benar. */
export async function activateFromSession(token: string): Promise<void> {
  const tenant = await getTenantFromHeaders();
  if (!tenant) return;
  const userId = verifyInviteToken(tenant.id, token);
  if (!userId) return;
  const { headers } = await import("next/headers");
  const { readSsoSession } = await import("@/lib/sso");
  const sso = readSsoSession((await headers()).get("cookie"));
  if (!sso) return;
  const [invited] = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenant.id), eq(users.id, userId)));
  if (!invited || invited.status !== "invited") return;
  if (invited.email !== sso.email) return;
  await db
    .update(users)
    .set({ status: "active" })
    .where(and(eq(users.tenantId, tenant.id), eq(users.id, invited.id)));
}
