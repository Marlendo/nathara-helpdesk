/**
 * GET /api/auth/login — mulai login SSO Nathara (publik).
 *
 * Membuat state + PKCE verifier (cookie httpOnly 10 menit), lalu redirect ke
 * IdP prod. Callback: /api/auth/callback.
 */
import { NextResponse, type NextRequest } from "next/server";
import {
  buildAuthorizeUrl,
  createPkcePair,
  createState,
  createSsoFlowCookies,
  requireSsoConfig,
  getSsoConfig,
} from "@/lib/sso";
import { apiError } from "@/lib/api";

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/app";
  if (/^\/app(\/|$)/.test(raw)) return raw;
  return "/app";
}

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
  for (const cookie of createSsoFlowCookies({ state, verifier })) {
    res.headers.append("set-cookie", cookie);
  }
  // Tujuan lanjutan dibawa via cookie `next` aman (bukan query terbuka).
  res.headers.append(
    "set-cookie",
    `ohd-sso-next=${encodeURIComponent(next)}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax`,
  );
  return res;
}
