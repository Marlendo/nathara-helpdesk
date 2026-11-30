/**
 * GET /api/auth/callback — callback SSO (publik).
 *
 * Verifikasi `state` (cookie) → tukar `code` (PKCE + anon key) → validasi JWT
 * RS256 via JWKS prod + cache → cek iss+aud+expiry → auto-provision upsert
 * `app.users` by `supabase_sub` → cookie sesi app (sliding ≤24 jam) → guard
 * `admin/HELPDESK` → inbox; selain itu 403 jelas + audit denied.
 */
import { NextResponse, type NextRequest } from "next/server";
import {
  SsoAccessDeniedError,
  clearSsoFlowCookies,
  createSsoSessionCookie,
  exchangeAuthCode,
  parseCookies,
  provisionSsoUser,
  publicAppUrl,
  readSsoFlowCookies,
  requireSsoConfig,
  getSsoConfig,
} from "@/lib/sso";

function failureUrl(request: NextRequest, code: string): URL {
  // OBS-002: basis publik env-driven (APP_URL/BASE_DOMAIN), bukan request.url
  // yang membocorkan host internal proxy (0.0.0.0:3000).
  const url = publicAppUrl(request, "/login");
  url.searchParams.set("error", code);
  return url;
}

export async function GET(request: NextRequest) {
  try {
    requireSsoConfig(getSsoConfig());
  } catch {
    return NextResponse.redirect(failureUrl(request, "sso-not-configured"));
  }
  const params = request.nextUrl.searchParams;
  if (params.get("error")) {
    return NextResponse.redirect(failureUrl(request, "sso-cancelled"));
  }
  const code = params.get("code") ?? "";
  const returnedState = params.get("state") ?? "";
  const flow = readSsoFlowCookies(request.headers.get("cookie"));
  const clearCookies = clearSsoFlowCookies();

  if (!code || !returnedState || !flow || flow.state !== returnedState) {
    const res = NextResponse.redirect(failureUrl(request, "sso-state"));
    for (const c of clearCookies) res.headers.append("set-cookie", c);
    return res;
  }

  try {
    const { claims, email } = await exchangeAuthCode({
      code,
      codeVerifier: flow.verifier,
    });
    const agent = await provisionSsoUser({
      sub: claims.sub,
      email,
      name: claims.name,
      role: claims.role,
      scope: claims.scope,
    });
    const jar = parseCookies(request.headers.get("cookie"));
    let next = "/app";
    try {
      const raw = jar.get("ohd-sso-next");
      if (raw && decodeURIComponent(raw).startsWith("/app")) next = decodeURIComponent(raw);
    } catch {
      next = "/app";
    }
    const res = NextResponse.redirect(publicAppUrl(request, next));
    for (const c of clearCookies) res.headers.append("set-cookie", c);
    res.headers.append(
      "set-cookie",
      "ohd-sso-next=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
    );
    res.headers.append(
      "set-cookie",
      createSsoSessionCookie({
        userId: agent.id,
        supabaseSub: claims.sub,
        email: agent.email,
        name: agent.name,
        role: claims.role,
        scope: claims.scope,
      }),
    );
    return res;
  } catch (err) {
    const res = NextResponse.redirect(
      failureUrl(
        request,
        err instanceof SsoAccessDeniedError ? "forbidden" : "sso-failed",
      ),
    );
    for (const c of clearCookies) res.headers.append("set-cookie", c);
    return res;
  }
}
