/**
 * POST/GET /api/auth/logout — hapus sesi app DULU, lalu redirect logout IdP
 * bila `SSO_LOGOUT_URL` terisi via file VPS (TODO-SSO-4). Kosong = fail-closed:
 * cukup hapus sesi + kembali ke /login, TANPA redirect ke host karangan.
 *
 * Denylist DB fase-1 TIDAK perlu (session stateless HMAC, expiry 24 jam).
 */
import { NextResponse, type NextRequest } from "next/server";
import {
  clearSsoFlowCookies,
  clearSsoSessionCookie,
  getSsoConfig,
  publicAppUrl,
} from "@/lib/sso";

function clearAll(res: NextResponse): NextResponse {
  res.headers.append("set-cookie", clearSsoSessionCookie());
  for (const cookie of clearSsoFlowCookies()) res.headers.append("set-cookie", cookie);
  res.headers.set("cache-control", "no-store");
  return res;
}

export async function POST() {
  return clearAll(NextResponse.json({ ok: true }));
}

export async function GET(request: NextRequest) {
  const config = getSsoConfig();
  const res = NextResponse.redirect(publicAppUrl(request, "/login"));
  if (config.logoutUrl) {
    try {
      const target = new URL(config.logoutUrl);
      // post_logout_redirect_uri = basis publik app (bukan host dari request).
      target.searchParams.set("post_logout_redirect_uri", publicAppUrl(request, "/login").toString());
      res.headers.set("location", target.toString());
    } catch {
      // URL logout invalid → tetap /login (fail-closed, tanpa redirect liar).
    }
  }
  return clearAll(res);
}
