/**
 * GET /api/auth/login — mulai login SSO Nathara (publik).
 *
 * Model B FINAL (flag `SSO_MODEL_B_ENABLED=true`): 302 MURNI ke UI sentral
 * `SSO_LOGIN_URL` dengan konteks penuh (client_id + redirect_uri `/auth/callback`
 * sama-persis + PKCE S256 + state), scope KOSONG. 3 cookie flow bertanda tangan
 * (state/verifier/next), HttpOnly+Secure+SameSite=Lax, Max-Age=600.
 * Interim dipertahankan untuk rollback (flag off → authorize Supabase + `/api/auth/callback`).
 * Tombol di /login SELALU lewat sini — TIDAK ada link langsung tanpa konteks.
 */
import { NextResponse, type NextRequest } from "next/server";
import {
  buildAuthorizeUrl,
  createPkcePair,
  createSsoFlowCookies,
  createState,
  getSsoConfig,
  requireSsoConfig,
  safeNext,
} from "@/lib/sso";
import { apiError } from "@/lib/api";

export async function GET(request: NextRequest) {
  try {
    requireSsoConfig(getSsoConfig());
  } catch (err) {
    return apiError(
      503,
      "sso_not_configured",
      err instanceof Error ? err.message : String(err),
    );
  }
  const state = createState();
  const { verifier, challenge } = createPkcePair();
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  const url = buildAuthorizeUrl({ state, codeChallenge: challenge });
  const res = NextResponse.redirect(url);
  // Urutan: cookie flow DULU; tidak ada cookie sesi di initiate.
  for (const cookie of createSsoFlowCookies({ state, verifier, next })) {
    res.headers.append("set-cookie", cookie);
  }
  res.headers.set("cache-control", "no-store");
  return res;
}
