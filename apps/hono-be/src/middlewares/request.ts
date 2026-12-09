/**
 * Konteks request /v1/*: resolusi tenant bare-domain + header keamanan.
 * `helmet` FE tidak ada (HTML statis), nginx yang memasang CSP; BE hanya
 * menambahkan header untuk respons API /v1/*.
 */
import { createMiddleware } from "hono/factory";
import { errorResponse } from "../lib/errors";

const RESERVED_SUBDOMAINS = new Set([
  "www", "console", "api", "status", "docs", "staging", "admin",
]);

export type RequestEnv = { Variables: { tenantSlug: string } };

function resolveSlug(hostHeader: string): string | null {
  const base = (process.env.BASE_DOMAIN ?? "help-desk.nathara.ac.id")
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
  const host = hostHeader.toLowerCase().split(":")[0] ?? "";
  if (host === base) return process.env.DEFAULT_TENANT_SLUG?.trim() || "helpdesk";
  if (host.endsWith(`.${base}`)) {
    const slug = host.slice(0, -(base.length + 1));
    if (!slug || slug.includes(".") || RESERVED_SUBDOMAINS.has(slug)) return null;
    return slug;
  }
  return null;
}

export const requestContext = createMiddleware<RequestEnv>(async (c, next) => {
  if (c.req.path.startsWith("/v1/")) {
    c.header("x-content-type-options", "nosniff");
    c.header("referrer-policy", "strict-origin-when-cross-origin");
    if (c.req.path === "/v1/health") return next();
    const slug = resolveSlug(c.req.header("host") ?? "");
    if (!slug) {
      return errorResponse(c, 404, "workspace_not_found", "Workspace tidak ditemukan.");
    }
    c.set("tenantSlug", slug);
  }
  await next();
});
