/**
 * Jalur lama BFF — fail-closed dengan satu callback aktif (`/auth/callback`
 * di FE + `/v1/auth/exchange` di BE). Tidak ada login lokal yang hidup.
 */
import { Hono } from "hono";
import { errorResponse } from "../lib/errors";

export const legacyRoutes = new Hono();

legacyRoutes.get("/api/auth/login", (c) => c.redirect("/login", 302));
legacyRoutes.get("/api/auth/callback", (c) =>
  c.redirect("/login?error=sso-interim-disabled", 302),
);

const gone = (message: string) => (_c: Parameters<typeof errorResponse>[0]) =>
  errorResponse(_c, 410, "gone", message);

legacyRoutes.post("/api/v1/auth/login", gone("Mobile password login dinonaktifkan (diganti SSO)."));
legacyRoutes.get("/api/v1/auth/authorize", gone("Mobile SSO handover dinonaktifkan."));
legacyRoutes.post("/api/v1/auth/exchange", gone("Mobile code exchange dinonaktifkan (diganti SSO)."));
legacyRoutes.post("/api/v1/auth/logout", gone("Gunakan POST /v1/auth/logout."));
