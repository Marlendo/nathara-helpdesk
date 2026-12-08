/**
 * GET /auth/callback — callback FINAL Model B (publik, path terdaftar di allowlist).
 *
 * Mesin protokol (sekali jalan, TANPA retry):
 *  state cookie → claimState 60 dtk anti-replay → clear flow cookie DULU →
 *  tukar `code` SEKALI-PAKAI via edge `sso-token` (BFF, apikey anon) →
 *  verifikasi RS256 JWKS (iss+expiry, TANPA AUD) → provision + guard
 *  admin/HELPDESK exact → cookie `ohd-sso` signed → redirect `next` `/app/*`.
 *
 * DILARANG `response.cookies.set/delete` di sini — pakai `headers.append` mentah,
 * dengan urutan clear flow DULU baru session cookie (pelajaran SIMRS-a).
 */
import { NextResponse, type NextRequest } from "next/server";
import {
  SsoAccessDeniedError,
  clearSsoFlowCookies,
  claimState,
  createSsoSessionCookie,
  exchangeAuthCode,
  getSsoConfig,
  isClaimed,
  provisionSsoUser,
  publicAppUrl,
  readSsoFlowCookies,
  readSsoSession,
  requireSsoConfig,
  safeNext,
  ssoAuthReject,
} from "@/lib/sso";

function failureUrl(request: NextRequest, code: string): URL {
  // Basis publik env-driven (APP_URL/BASE_DOMAIN), bukan request.url yang
  // membocorkan host internal proxy (0.0.0.0:3000).
  const url = publicAppUrl(request, "/login");
  url.searchParams.set("error", code);
  return url;
}

function withClearedFlow(res: NextResponse): NextResponse {
  for (const cookie of clearSsoFlowCookies()) res.headers.append("set-cookie", cookie);
  res.headers.set("cache-control", "no-store");
  return res;
}

export async function GET(request: NextRequest) {
  let config;
  try {
    config = getSsoConfig();
    requireSsoConfig(config);
  } catch {
    ssoAuthReject("idp-reject", { reason: "not-configured" });
    return withClearedFlow(NextResponse.redirect(failureUrl(request, "sso-not-configured")));
  }
  // Fail-closed: path FINAL hanya aktif bila flag Model B menyala.
  if (!config.modelBEnabled) {
    return withClearedFlow(NextResponse.redirect(failureUrl(request, "sso-model-b-disabled")));
  }

  const params = request.nextUrl.searchParams;
  if (params.get("error")) {
    return withClearedFlow(NextResponse.redirect(failureUrl(request, "sso-cancelled")));
  }

  const code = params.get("code") ?? "";
  const returnedState = params.get("state") ?? "";
  const flow = readSsoFlowCookies(request.headers.get("cookie"));

  if (!code || !returnedState || !flow || flow.state !== returnedState) {
    ssoAuthReject("state-mismatch");
    return withClearedFlow(NextResponse.redirect(failureUrl(request, "sso-state")));
  }

  // Idempotensi: state yang sudah diklaim + sesi masih valid ⇒ 302 lanjut,
  // TANPA exchange kedua (double-click / tombol back / StrictMode).
  if (isClaimed(returnedState)) {
    if (readSsoSession(request.headers.get("cookie"))) {
      return withClearedFlow(
        NextResponse.redirect(publicAppUrl(request, safeNext(flow.next))),
      );
    }
    ssoAuthReject("state-mismatch", { reason: "claimed" });
    return withClearedFlow(NextResponse.redirect(failureUrl(request, "sso-state")));
  }
  if (!claimState(returnedState)) {
    ssoAuthReject("state-mismatch", { reason: "claimed" });
    return withClearedFlow(NextResponse.redirect(failureUrl(request, "sso-state")));
  }

  try {
    // Satu code = SATU POST edge. TANPA retry (even on 429).
    const { claims, email } = await exchangeAuthCode({
      code,
      codeVerifier: flow.verifier,
      redirectUri: config.callbackUrl,
    });
    const agent = await provisionSsoUser({
      sub: claims.sub,
      email,
      name: claims.name,
      role: claims.role,
      scope: claims.scope,
    });

    // URUTAN WAJIB: hapus cookie flow DULU, baru append cookie sesi.
    const res = NextResponse.redirect(publicAppUrl(request, safeNext(flow.next)));
    withClearedFlow(res);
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
    // State tetap terklaim sampai TTL 60 dtk → code lama TIDAK bisa ditukar ulang.
    if (!(err instanceof SsoAccessDeniedError)) {
      // Label sudah dicatat di flow/verify untuk cabang yang diketahui.
      console.warn("[sso] callback ditolak");
    }
    const res = NextResponse.redirect(
      failureUrl(request, err instanceof SsoAccessDeniedError ? "forbidden" : "sso-failed"),
    );
    return withClearedFlow(res);
  }
}
