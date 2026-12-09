/**
 * CSRF untuk POST /v1/*: Origin/Referer harus sama-origin dengan basis publik
 * env-driven + cookie SameSite=Lax. Tidak ada token ganda di FE (PKCE tetap BE).
 */
import { createMiddleware } from "hono/factory";
import { errorResponse } from "../lib/errors";
import { auditReject } from "../lib/audit";

function expectedHost(): string {
  const raw =
    process.env.APP_URL?.trim() ||
    (process.env.BASE_DOMAIN?.trim() ? `https://${process.env.BASE_DOMAIN.trim()}` : "");
  try {
    return new URL(raw).host.toLowerCase();
  } catch {
    return "";
  }
}

function matches(raw: string | undefined, host: string): boolean {
  if (!raw) return true; // klien non-browser (curl) — dicatat di laporan smoke
  try {
    return new URL(raw).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

export const csrfGuard = createMiddleware(async (c, next) => {
  const method = c.req.method;
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
  const host = expectedHost();
  // Fail-closed: tanpa basis publik yang valid, POST ditolak (SOP §7).
  if (!host || !matches(c.req.header("origin"), host) || !matches(c.req.header("referer"), host)) {
    auditReject("csrf", { reason: "origin-mismatch" });
    return errorResponse(c, 403, "csrf", "Origin/Referer tidak diizinkan.");
  }
  await next();
});
