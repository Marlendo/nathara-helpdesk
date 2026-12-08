/**
 * GET /api/auth/callback — callback INTERIM (Model A, rollback path).
 *
 * Dipertahankan sementara sampai allowlist callback FINAL `/auth/callback`
 * terdaftar. Bila flag `SSO_MODEL_B_ENABLED=true`, path ini FAIL-CLOSED
 * (302 /login?error=sso-interim-disabled) — tidak ada dua jalur login aktif.
 * Tetap pakai state + PKCE + JWKS + guard yang sama dengan callback FINAL.
 */
import { NextResponse, type NextRequest } from "next/server";
import {
  SsoAccessDeniedError,
  clearSsoFlowCookies,
  claimState,
  createSsoSessionCookie,
  exchangeAuthCode,
  getSsoConfig,
  provisionSsoUser,
  publicAppUrl,
  readSsoFlowCookies,
  readSsoSession,
  requireSsoConfig,
  safeNext,
  ssoAuthReject,
} from "@/lib/sso";

function failureUrl(request: NextRequest, code: string): URL {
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
  if (config.modelBEnabled) {
    return withClearedFlow(
      NextResponse.redirect(failureUrl(request, "sso-interim-disabled")),
    );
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

  try {
    if (!claimState(returnedState)) {
      if (readSsoSession(request.headers.get("cookie"))) {
        return withClearedFlow(
          NextResponse.redirect(publicAppUrl(request, safeNext(flow.next))),
        );
      }
      ssoAuthReject("state-mismatch", { reason: "claimed" });
      return withClearedFlow(NextResponse.redirect(failureUrl(request, "sso-state")));
    }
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
    const res = NextResponse.redirect(publicAppUrl(request, safeNext(flow.next)));
    // Urutan: clear flow DULU, baru session cookie.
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
    if (!(err instanceof SsoAccessDeniedError)) console.warn("[sso] interim callback ditolak");
    return withClearedFlow(
      NextResponse.redirect(
        failureUrl(request, err instanceof SsoAccessDeniedError ? "forbidden" : "sso-failed"),
      ),
    );
  }
}
