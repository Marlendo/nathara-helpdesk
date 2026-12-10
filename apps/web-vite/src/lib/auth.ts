/**
 * Guard tipis client. Guard SEJATI ada di BE Hono:
 * - `/v1/auth/me` = A1 agen (admin/HELPDESK exact) → `_app`.
 * - `/v1/auth/portal-me` = P1 portal (sesi + sub + email, tanpa role) →
 *   `_desk_portal` / `_help_portal` (SA-HelpDesk 0013).
 * FE hanya menerjemahkan 401 → /login?next= dan 403 → /403.
 * TIDAK menyimpan token/code/verifier di localStorage/sessionStorage.
 */
export type MeResponse = {
  agent: { id: string; email: string; name: string; role: string };
  workspace: { slug: string; name: string };
  session: { id: string };
};

/** Identitas portal — sengaja TANPA role/workspace agen. */
export type PortalMeResponse = {
  user: { id: string; email: string; name: string };
  session: { id: string };
};

/** `reason` berkode dari BE (mis. email-missing) untuk copy /403 yang tepat. */
export type MeResult = { status: number; me?: MeResponse; portalMe?: PortalMeResponse; reason?: string };

function codedReason(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-z0-9_.-]{1,64}$/i.test(value) ? value : undefined;
}

async function fetchIdentity(url: string): Promise<MeResult> {
  try {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      let reason: string | undefined;
      try {
        const body = (await res.json()) as { error?: { details?: { reason?: string } } };
        reason = codedReason(body.error?.details?.reason);
      } catch {
        /* respons bukan JSON */
      }
      return { status: res.status, reason };
    }
    return { status: res.status, me: (await res.json()) as MeResponse };
  } catch {
    return { status: 0 };
  }
}

/** Guard tipis `_app` — endpoint admin-only. */
export async function fetchMe(): Promise<MeResult> {
  return fetchIdentity("/v1/auth/me");
}

/** Guard tipis `_desk_portal` / `_help_portal` — endpoint P1 (tanpa role agen). */
export async function fetchPortalMe(): Promise<MeResult> {
  try {
    const res = await fetch("/v1/auth/portal-me", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      let reason: string | undefined;
      try {
        const body = (await res.json()) as { error?: { details?: { reason?: string } } };
        reason = codedReason(body.error?.details?.reason);
      } catch {
        /* respons bukan JSON */
      }
      return { status: res.status, reason };
    }
    return { status: res.status, portalMe: (await res.json()) as PortalMeResponse };
  } catch {
    return { status: 0 };
  }
}
