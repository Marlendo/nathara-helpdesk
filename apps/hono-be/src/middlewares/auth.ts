/**
 * Guard SEJATI (default-deny): role == 'admin' AND scope == 'HELPDESK' exact.
 * Sesi dibaca dari cookie `ohd-sso` bertanda tangan (httpOnly). FE tidak
 * pernah dipercaya untuk mengambil keputusan autorisasi.
 */
import { createMiddleware } from "hono/factory";
import { errorResponse } from "../lib/errors";
import { auditReject } from "../lib/audit";
import { isSsoAdmin } from "../lib/provision";
import { readSsoSession, type SsoSession } from "../lib/session";

export type AuthEnv = {
  Variables: { session: SsoSession; tenantSlug: string };
};

export const requireSso = createMiddleware<AuthEnv>(async (c, next) => {
  let session: SsoSession | null = null;
  try {
    session = readSsoSession(c.req.header("cookie") ?? null);
  } catch {
    session = null;
  }
  if (!session) {
    return errorResponse(c, 401, "unauthorized", "Sesi tidak ditemukan. Masuk dengan SSO Nathara.");
  }
  if (!isSsoAdmin(session.role, session.scope)) {
    auditReject("role-scope", { reason: "session-guard" });
    return errorResponse(
      c,
      403,
      "forbidden",
      "Akun Anda tidak memiliki akses HelpDesk — hubungi admin HelpDesk.",
    );
  }
  c.set("session", session);
  await next();
});
