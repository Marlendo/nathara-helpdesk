/**
 * Guard SEJATI (default-deny). Dua lapis (SA-HelpDesk 0013):
 *
 * - `requireSso` = Lapis A1, role == 'admin' AND scope == 'HELPDESK' exact.
 *   Dipakai `/app/*` + semua loader/action agen. TIDAK dilemahkan.
 * - `requirePortalSession` = Lapis P1, sesi valid + sub + email asli, TANPA cek
 *   role/scope. Dipakai `/help/*` + `/desk/*` + `/v1/auth/portal-me`.
 *
 * Sesi dibaca dari cookie `ohd-sso` bertanda tangan (httpOnly). FE tidak
 * pernah dipercaya untuk mengambil keputusan autorisasi.
 */
import { createMiddleware } from "hono/factory";
import type { Context } from "hono";
import { errorResponse } from "../lib/errors";
import { auditReject } from "../lib/audit";
import { ssoAuthReject } from "../lib/reject-log";
import { isSsoAdmin } from "../lib/provision";
import { SSO_EMAIL_MISSING_MESSAGE, SSO_FORBIDDEN_MESSAGE } from "../lib/verify";
import { readSsoSession, type SsoSession } from "../lib/session";

export type AuthEnv = {
  Variables: {
    session: SsoSession;
    tenantSlug: string;
    /** Hanya diisi oleh guard campuran (attachments); opsional untuk rute lain. */
    authMode?: "agent" | "portal";
  };
};

function readSession(c: Context): SsoSession | null {
  try {
    return readSsoSession(c.req.header("cookie") ?? null);
  } catch {
    return null;
  }
}

function unauthorized(c: Context) {
  return errorResponse(c, 401, "unauthorized", "Sesi tidak ditemukan. Masuk dengan SSO Nathara.");
}

function agentForbidden(c: Context) {
  auditReject("role-scope", { reason: "session-guard" });
  return errorResponse(c, 403, "forbidden", SSO_FORBIDDEN_MESSAGE);
}

function identityForbidden(c: Context, reason: "sub-missing" | "email-missing") {
  ssoAuthReject("provision-reject", { status: 403, reason });
  return errorResponse(
    c,
    403,
    "forbidden",
    reason === "email-missing" ? SSO_EMAIL_MISSING_MESSAGE : SSO_FORBIDDEN_MESSAGE,
    { reason },
  );
}

/** Lapis A1 — guard agen EXACT (tidak berubah oleh addendum 0013). */
export const requireSso = createMiddleware<AuthEnv>(async (c, next) => {
  const session = readSession(c);
  if (!session) return unauthorized(c);
  if (!isSsoAdmin(session.role, session.scope)) return agentForbidden(c);
  c.set("session", session);
  c.set("authMode", "agent");
  await next();
});

/**
 * Lapis P1 — guard portal: signature + exp (di `readSsoSession`) + sub + email.
 * SENGAJA TIDAK memanggil `isSsoAdmin`. User SSO non-admin yang identitasnya
 * asli lolos; sesi hilang/rusak = 401; sub/email kosong = 403 fail-closed.
 */
export const requirePortalSession = createMiddleware<AuthEnv>(async (c, next) => {
  const session = readSession(c);
  if (!session) return unauthorized(c);
  if (!session.supabaseSub) return identityForbidden(c, "sub-missing");
  if (!session.email) return identityForbidden(c, "email-missing");
  c.set("session", session);
  c.set("authMode", "portal");
  await next();
});

/**
 * Guard campuran untuk lampiran: agen A1 ATAU portal P1. Beda mode dipakai
 * handler untuk menerapkan cek kepemilikan (R4). TIDAK dipakai rute agen lain.
 */
export const requirePortalOrAgentSession = createMiddleware<AuthEnv>(async (c, next) => {
  const session = readSession(c);
  if (!session) return unauthorized(c);
  const admin = isSsoAdmin(session.role, session.scope);
  if (!admin) {
    if (!session.supabaseSub) return identityForbidden(c, "sub-missing");
    if (!session.email) return identityForbidden(c, "email-missing");
  }
  c.set("session", session);
  c.set("authMode", admin ? "agent" : "portal");
  await next();
});
